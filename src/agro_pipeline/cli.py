import argparse
import logging
import os
import sys
from datetime import date

import structlog

from agro_pipeline import config


def _silenciar_agrobr() -> None:
    # o agrobr loga via structlog sem configurar nível: sem isto, sai debug com traceback
    structlog.configure(wrapper_class=structlog.make_filtering_bound_logger(logging.WARNING))


def _init_db(_: argparse.Namespace) -> None:
    from agro_pipeline.db.inicializar import inicializar

    resumo = inicializar()
    print(f"schema aplicado: {resumo['fontes']} fontes, {resumo['series_ativas']} séries ativas")


def _carregar_dataset():
    import pandas as pd
    from sqlalchemy import text

    from agro_pipeline.db.conexao import engine

    with engine().connect() as conn:
        return pd.read_sql(text("SELECT * FROM vw_dataset_diario"), conn, parse_dates=["data"]).set_index("data")


def _experimento(args: argparse.Namespace) -> None:
    from pathlib import Path

    from agro_pipeline.db.conexao import engine
    from agro_pipeline.ml.experimento import executar, metricas

    ds = _carregar_dataset()
    saida = Path(args.saida)
    rodadas = executar(ds, saida)
    for r in rodadas:
        m = metricas(r.previsoes)
        print(f"{r.alvo:<6} h={r.h}  dias de teste={len(r.previsoes):>5}  "
              + "  ".join(f"{mod}: MAE {m.loc[mod, 'MAE']:.3f} ({m.loc[mod, 'MAE_rel_ingenuo']:.3f}×)"
                          for mod in m.index))
        f = r.futuro
        print(f"{'':<8} previsão para {f['data_alvo']:%d/%m/%Y}: R$ {f['prev_xgboost']:.2f} "
              f"(faixa 80%: {f['prev_xgboost_inf']:.2f}–{f['prev_xgboost_sup']:.2f}; "
              f"último preço R$ {f['preco']:.2f} em {f['data']:%d/%m/%Y})")
    print(f"\nresultados em {saida / 'resultados.md'}")

    if not args.sem_banco:
        from agro_pipeline.ml.persistencia import gravar

        with engine().begin() as conn:
            print(f"gravado no banco: ml_execucao #{gravar(conn, ds, rodadas)}")


def _kfold(args: argparse.Namespace) -> None:
    """Compara k-fold embaralhado × temporal × walk-forward. Só lê o banco."""
    from pathlib import Path

    from agro_pipeline.ml.validacao_cruzada import comparar, gravar

    ds = _carregar_dataset()
    resumo, detalhe = comparar(ds)
    saida = Path(args.saida)
    gravar(ds, resumo, detalhe, saida)
    for (produto, h, esquema), r in resumo.iterrows():
        print(f"{produto:<6} h={h}  {esquema:<17} MAE ÷ ingênuo {r['mae_rel_agregado']:.3f} "
              f"(folds: {r['mae_rel_media']:.3f} ± {r['mae_rel_desvio']:.3f}, "
              f"venceu {r['folds_vencidos']}/{r['n_folds']})")
    print(f"\nresultados em {saida / 'resultados_kfold.md'}")


def _criar_usuario_painel(_: argparse.Namespace) -> None:
    """Cria (ou troca a senha do) usuário somente leitura do painel publicado.

    A URL de conexão vai para .streamlit/secrets.toml (fora do git), de onde é copiada para
    os Secrets do Streamlit Cloud. A senha nunca é impressa.
    """
    import secrets
    from pathlib import Path

    from sqlalchemy import text

    from agro_pipeline.db.conexao import engine
    from agro_pipeline.db.inicializar import PAPEL_PAINEL, sql_permissoes_painel

    senha = secrets.token_urlsafe(24)  # só A-Z a-z 0-9 - _: seguro em SQL e em URL
    with engine().begin() as conn:
        existe = conn.execute(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": PAPEL_PAINEL}).first()
        conn.exec_driver_sql(f"{'ALTER' if existe else 'CREATE'} ROLE {PAPEL_PAINEL} WITH LOGIN PASSWORD '{senha}'")
        # defesa extra: mesmo com GRANT errado, a sessão desse usuário não consegue escrever
        conn.exec_driver_sql(f"ALTER ROLE {PAPEL_PAINEL} SET default_transaction_read_only = on")
        conn.exec_driver_sql(sql_permissoes_painel())

    dono = config.database_url()
    # no pooler do Supabase o usuário vem como <papel>.<id do projeto>
    sufixo = "." + dono.username.split(".", 1)[1] if "." in (dono.username or "") else ""
    url = dono.set(username=PAPEL_PAINEL + sufixo, password=senha)

    destino = Path(".streamlit/secrets.toml")
    destino.parent.mkdir(exist_ok=True)
    destino.write_text(
        "# Conexão SOMENTE LEITURA do painel. Não commitar (está no .gitignore).\n"
        "# Copie este conteúdo para Settings > Secrets do app no Streamlit Cloud.\n"
        f'DATABASE_URL = "{url.render_as_string(hide_password=False)}"\n',
        encoding="utf-8",
    )
    print(f"usuário {PAPEL_PAINEL} {'atualizado (senha trocada)' if existe else 'criado'}; "
          f"conexão gravada em {destino}")


def _coletar(args: argparse.Namespace) -> None:
    from agro_pipeline.pipeline import executar

    modo = "backfill" if args.comando == "backfill" else "incremental"
    resultado = executar(modo=modo, desde=args.desde, fontes=args.fonte)

    print(f"\nexecução #{resultado.execucao_id} ({modo}): {resultado.status.upper()}\n")
    print(f"{'tarefa':<20} {'status':<8} {'método':<30} {'janela':<23} "
          f"{'receb.':>7} {'rejeit.':>7} {'inser.':>7} {'revis.':>6} {'tempo':>7}")
    for r in resultado.tarefas:
        print(f"{r.tarefa:<20} {r.status:<8} {(r.metodo or '-'):<30} {r.inicio} → {r.fim} "
              f"{r.recebidas:>7} {r.rejeitadas:>7} {r.inseridas:>7} {r.revisadas:>6} "
              f"{r.duracao_ms / 1000:>6.1f}s")
        if r.rejeicoes:
            print(f"{'':<20} rejeições: {r.rejeicoes}")
        if r.erro:
            print(f"{'':<20} erro: {r.erro.strip().splitlines()[-1]}")

    print()
    if resultado.erro_qualidade:
        print(f"qualidade: falhou ao rodar as checagens\n{resultado.erro_qualidade}")
    else:
        print("\n".join(_linhas_qualidade(resultado.checagens)))

    _resumo_github(resultado, modo)
    if resultado.status != "sucesso" or resultado.erro_qualidade or _tem_erro(resultado.checagens):
        sys.exit(1)


def _qualidade(_: argparse.Namespace) -> None:
    from agro_pipeline.db.conexao import engine
    from agro_pipeline.quality.checks import executar_checagens

    with engine().begin() as conn:
        checagens = executar_checagens(conn, config.hoje())
    print("\n".join(_linhas_qualidade(checagens, todas=True)))
    if _tem_erro(checagens):
        sys.exit(1)


def _tem_erro(checagens) -> bool:
    return any(c.severidade == "erro" and not c.aprovada for c in checagens)


def _linhas_qualidade(checagens, todas: bool = False) -> list[str]:
    from agro_pipeline.quality.checks import resumir


    reprovadas = [c for c in checagens if not c.aprovada]
    linhas = [
        f"qualidade: {len(checagens)} checagens, {len(checagens) - len(reprovadas)} aprovadas, "
        f"{sum(c.severidade == 'aviso' for c in reprovadas)} avisos, "
        f"{sum(c.severidade == 'erro' for c in reprovadas)} erros"
    ]
    for c in checagens if todas else reprovadas + [c for c in checagens if c.serie is None]:
        marca = "ok " if c.aprovada else c.severidade.upper()
        linhas.append(f"  [{marca:<5}] {(c.serie or 'execução'):<30} {c.regra:<18} {resumir(c)}")
    return linhas


def _resumo_github(resultado, modo: str) -> None:
    """No GitHub Actions, escreve a tabela da execução na página do run."""
    caminho = os.environ.get("GITHUB_STEP_SUMMARY")
    if not caminho:
        return
    linhas = [
        f"### Execução #{resultado.execucao_id} ({modo}): {resultado.status.upper()}",
        "",
        "| tarefa | status | método | janela | recebidas | rejeitadas | inseridas | revisadas | tempo |",
        "|---|---|---|---|---:|---:|---:|---:|---:|",
    ]
    for r in resultado.tarefas:
        status = r.status if not r.erro else f"{r.status}: {r.erro.strip().splitlines()[-1]}"
        linhas.append(
            f"| {r.tarefa} | {status} | {r.metodo or '-'} | {r.inicio} → {r.fim} | {r.recebidas} "
            f"| {r.rejeitadas} | {r.inseridas} | {r.revisadas} | {r.duracao_ms / 1000:.1f}s |"
        )
    if resultado.erro_qualidade:
        linhas += ["", "**Qualidade:** falhou ao rodar as checagens"]
    else:
        linhas += ["", "```", *_linhas_qualidade(resultado.checagens), "```"]
    with open(caminho, "a", encoding="utf-8") as f:
        f.write("\n".join(linhas) + "\n")


def main(argv: list[str] | None = None) -> None:
    _silenciar_agrobr()
    parser = argparse.ArgumentParser(prog="agro_pipeline")
    sub = parser.add_subparsers(dest="comando", required=True)

    sub.add_parser("init-db", help="cria/atualiza o schema e o catálogo de séries").set_defaults(
        func=_init_db
    )

    for nome, ajuda in [
        ("run", "coleta incremental (desde o último dado gravado de cada série)"),
        ("backfill", "coleta o histórico completo a partir de --desde"),
    ]:
        p = sub.add_parser(nome, help=ajuda)
        p.add_argument("--desde", type=date.fromisoformat, default=config.DESDE_PADRAO,
                       help=f"data inicial AAAA-MM-DD (padrão {config.DESDE_PADRAO})")
        p.add_argument("--fonte", action="append", choices=["cepea", "bcb", "nasa_power"],
                       help="restringe a uma fonte (pode repetir)")
        p.set_defaults(func=_coletar)

    sub.add_parser("qualidade", help="roda as checagens de qualidade sobre o banco").set_defaults(
        func=_qualidade
    )
    sub.add_parser(
        "criar-usuario-painel", help="cria/troca a senha do usuário somente leitura do painel publicado"
    ).set_defaults(func=_criar_usuario_painel)
    p = sub.add_parser("experimento", help="experimento de validação (baseline × XGBoost); requer .[ml]")
    p.add_argument("--saida", default="docs/experimento", help="pasta dos resultados")
    p.add_argument("--sem-banco", action="store_true", help="não grava os resultados nas tabelas ml_*")
    p.set_defaults(func=_experimento)
    p = sub.add_parser("kfold", help="k-fold embaralhado × temporal × walk-forward (só leitura); requer .[ml]")
    p.add_argument("--saida", default="docs/experimento/kfold", help="pasta dos resultados")
    p.set_defaults(func=_kfold)

    args = parser.parse_args(argv)
    args.func(args)
