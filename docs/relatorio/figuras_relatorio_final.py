"""Figuras do Relatório Final (leitura apenas; nada é gravado no banco).

Gera em docs/relatorio/figuras_final/:
- fig_operacao.png: duração de cada execução diária e atraso do agendador do GitHub Actions;
- fig_previsoes_conferidas.png: previsões diárias (com faixa de 80%) × preço que de fato ocorreu;
- fig_mae_relativo_por_ano.png: erro relativo ao ingênuo por ano, da última execução do experimento.

Uso (na raiz, com a .venv): python docs/relatorio/figuras_relatorio_final.py
O arquivo de execuções do GitHub (JSON da API pública de runs) é opcional: --runs runs.json
"""

import argparse
import json
from datetime import timedelta
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402
from sqlalchemy import text  # noqa: E402

from agro_pipeline.db.conexao import engine  # noqa: E402
from agro_pipeline.ml import graficos  # noqa: E402
from agro_pipeline.ml.graficos import AZUL, MUTED, SECUNDARIA, TINTA, _estilo  # noqa: E402

AMBAR = "#c98500"  # alerta (sempre acompanhado de rótulo na legenda)
DESTINO = Path(__file__).with_name("figuras_final")


def _ler(sql: str, **p) -> pd.DataFrame:
    with engine().connect() as c:
        return pd.read_sql(text(sql), c, params=p)


def fig_operacao(runs_json: Path | None) -> None:
    ex = _ler("""
        SELECT e.id, e.iniciada_em, EXTRACT(EPOCH FROM e.finalizada_em - e.iniciada_em) AS dur
        FROM execucao e WHERE e.ambiente = 'github_actions' ORDER BY e.id
    """)
    ex["iniciada_em"] = pd.to_datetime(ex["iniciada_em"], utc=True)
    # dia agendado = dia (UTC) do disparo das 22:00 UTC que originou a execução
    ag = ex["iniciada_em"].dt.floor("D") + pd.Timedelta(hours=22)
    ag = ag.where(ag <= ex["iniciada_em"], ag - pd.Timedelta(days=1))
    ex["agendado"] = ag
    ex["atraso_h"] = (ex["iniciada_em"] - ex["agendado"]).dt.total_seconds() / 3600
    ex["alerta"] = False
    ex["manual"] = ex["id"] == ex["id"].min()  # sem o JSON: a 1ª execução na nuvem foi um teste manual
    if runs_json and runs_json.exists():
        runs = json.loads(runs_json.read_text(encoding="utf-8"))["workflow_runs"]

        def marcar(coluna: str, filtro) -> None:
            ex[coluna] = False
            for r in runs:  # a execução registrada no banco começa poucos segundos depois do disparo
                if filtro(r):
                    perto = (ex["iniciada_em"] - pd.Timestamp(r["created_at"])).abs() < timedelta(minutes=10)
                    ex.loc[perto, coluna] = True

        marcar("alerta", lambda r: r["event"] == "schedule" and r["conclusion"] == "failure")
        marcar("manual", lambda r: r["event"] == "workflow_dispatch")
    ex = ex[~ex["manual"]].copy()
    ex["dia"] = (ex["agendado"] - pd.Timedelta(hours=3)).dt.tz_localize(None).dt.normalize()

    _estilo()
    fig, (a1, a2) = plt.subplots(2, 1, figsize=(10, 5.6), sharex=True)
    cores = [AMBAR if a else AZUL for a in ex["alerta"]]
    a1.bar(ex["dia"], ex["dur"], width=0.8, color=cores)
    a1.set_ylabel("segundos")
    a1.set_title("Duração de cada execução diária", loc="left", fontsize=11)
    from matplotlib.patches import Patch
    a1.legend(handles=[Patch(color=AZUL, label="Coleta concluída"),
                       Patch(color=AMBAR, label="Coleta concluída, com alerta de defasagem da NASA")],
              loc="upper right", ncols=2)
    a1.set_ylim(0, ex["dur"].max() * 1.35)
    a2.plot(ex["dia"], ex["atraso_h"], color=TINTA, linewidth=2, marker="o", markersize=4)
    a2.set_ylabel("horas")
    a2.set_title("Atraso do início em relação ao horário agendado (19h)", loc="left", fontsize=11)
    a2.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    a2.xaxis.set_major_locator(mdates.WeekdayLocator(byweekday=mdates.MO))
    fig.tight_layout()
    fig.savefig(DESTINO / "fig_operacao.png", dpi=180)
    plt.close(fig)
    print("operação:", len(ex), "execuções agendadas;", int(ex["alerta"].sum()), "com alerta")


def fig_previsoes() -> None:
    df = _ler("""
        SELECT p.ml_execucao_id, p.produto, p.horizonte, p.data, p.data_alvo, p.prev_xgboost,
               p.prev_xgboost_inf AS inf, p.prev_xgboost_sup AS sup, o.valor AS real
        FROM ml_previsao p
        JOIN serie s ON s.codigo = 'cepea.' || p.produto
        JOIN observacao o ON o.serie_id = s.id AND o.data = p.data_alvo
        WHERE p.tipo = 'futuro'
        ORDER BY p.produto, p.horizonte, p.data, p.ml_execucao_id DESC
    """).drop_duplicates(["produto", "horizonte", "data"])
    df["data_alvo"] = pd.to_datetime(df["data_alvo"])

    _estilo()
    fig, eixos = plt.subplots(2, 2, figsize=(10.5, 6.4), sharex=True)
    for i, produto in enumerate(("soja", "milho")):
        for j, h in enumerate((1, 5)):
            ax = eixos[i, j]
            p = df[(df["produto"] == produto) & (df["horizonte"] == h)].sort_values("data_alvo")
            dentro = ((p["real"] >= p["inf"]) & (p["real"] <= p["sup"])).sum()
            ax.fill_between(p["data_alvo"], p["inf"], p["sup"], color=AZUL, alpha=0.15, linewidth=0,
                            label="Faixa de 80% do XGBoost")
            ax.plot(p["data_alvo"], p["prev_xgboost"], color=AZUL, linewidth=2, label="Previsão do XGBoost")
            ax.plot(p["data_alvo"], p["real"], color=TINTA, linewidth=2, marker="o", markersize=3.5,
                    label="Preço que ocorreu")
            rotulo = "1 pregão" if h == 1 else f"{h} pregões"
            ax.set_title(f"{produto.capitalize()}, {rotulo} à frente", loc="left", fontsize=11)
            ax.text(0.99, 0.03, f"real dentro da faixa: {dentro} de {len(p)}", transform=ax.transAxes,
                    ha="right", va="bottom", fontsize=9, color=SECUNDARIA)
            ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
            if j == 0:
                ax.set_ylabel("R$/saca de 60 kg")
    eixos[0, 0].legend(loc="upper left", fontsize=8.5)
    fig.tight_layout()
    fig.savefig(DESTINO / "fig_previsoes_conferidas.png", dpi=180)
    plt.close(fig)
    print("previsões conferidas:", len(df))


def fig_mae_por_ano() -> None:
    mid = int(_ler("SELECT max(id) AS i FROM ml_execucao")["i"].iloc[0])
    m = _ler("""SELECT produto, horizonte, modelo, ano, mae FROM ml_metrica
                WHERE ml_execucao_id = :i AND ano IS NOT NULL""", i=mid)
    maes = {(prod, int(h)): g.pivot_table(index="ano", columns="modelo", values="mae")
            for (prod, h), g in m.groupby(["produto", "horizonte"])}
    graficos.mae_relativo_por_ano(maes, DESTINO / "fig_mae_relativo_por_ano.png")
    print("MAE por ano: ml_execucao", mid)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=Path, default=None)
    args = ap.parse_args()
    DESTINO.mkdir(exist_ok=True)
    fig_operacao(args.runs)
    fig_previsoes()
    fig_mae_por_ano()
    _ = MUTED
