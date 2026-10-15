"""Experimento de validação: o dataset serve para previsão?

Compara, em validação walk-forward anual, três previsões do preço h pregões à frente:
- ingênuo: amanhã = hoje (retorno zero) — a referência que dá sentido às métricas;
- sazonal: repete a variação do mesmo ponto do ano anterior;
- XGBoost: parâmetros fixos (sem otimização — fora do escopo), features de features.py.

Os modelos preveem o log-retorno; o preço previsto é preco_t * exp(retorno previsto).
"""

import hashlib
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from agro_pipeline.ml.features import colunas_features, montar_dados

HORIZONTES = (1, 5)
ALVOS = ("soja", "milho")
PRIMEIRO_ANO_TESTE = 2019
MIN_TREINO = 500
# Parâmetros fixos, escolhidos antes do experimento (não otimizados — fora do escopo e
# arriscaria "decorar" os anos de teste). Configuração conservadora para série financeira
# ruidosa: muitas árvores pequenas aprendendo devagar, cada uma vendo parte dos dados.
PARAMS_XGB = dict(
    n_estimators=400,       # 400 árvores somadas em sequência (cada uma corrige o erro das anteriores)
    max_depth=3,            # árvores rasas: no máximo 3 perguntas -> interações simples, menos sobreajuste
    learning_rate=0.03,     # cada árvore contribui só 3% da correção: aprende devagar e generaliza melhor
    subsample=0.8,          # cada árvore treina em 80% dos dias (sorteados): reduz variância
    colsample_bytree=0.8,   # e vê 80% das features: evita depender de uma só
    min_child_weight=5,     # folha precisa de "peso" mínimo: não cria regra para poucos dias atípicos
    random_state=0,         # reprodutível
    n_jobs=4,
)
FAIXA = (0.10, 0.90)  # faixa de 80% da previsão futura, a partir dos erros recentes do teste
JANELA_ERROS = pd.Timedelta(days=730)
MODELOS = ("ingenuo", "sazonal", "xgboost")
NOME_MODELO = {"ingenuo": "Ingênuo (amanhã = hoje)", "sazonal": "Sazonal (ano anterior)", "xgboost": "XGBoost"}


@dataclass
class Rodada:
    alvo: str
    h: int
    previsoes: pd.DataFrame  # uma linha por dia de teste
    importancia: pd.Series  # ganho médio por feature entre os anos
    futuro: dict | None = None  # previsão a partir do último dia com dado


def particionar(df: pd.DataFrame, ano: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Treino = linhas cujo alvo (t+h) termina antes de 1º/jan do ano; teste = linhas do ano.

    Filtrar pela data do alvo, e não pela data t, evita que os últimos dias do treino
    "enxerguem" preços que já estão dentro do ano de teste.
    """
    validas = df[~df["excluida"] & df["y"].notna()]
    return validas[validas["data_alvo"] < pd.Timestamp(ano, 1, 1)], validas[validas.index.year == ano]


def walk_forward(df: pd.DataFrame, anos: list[int]) -> tuple[pd.DataFrame, pd.Series]:
    """Para cada ano de teste, treina um modelo novo só com o passado."""
    from xgboost import XGBRegressor

    feats = colunas_features(df)
    partes, importancias = [], []
    for ano in anos:
        treino, teste = particionar(df, ano)
        if teste.empty or len(treino) < MIN_TREINO:
            continue
        modelo = XGBRegressor(**PARAMS_XGB).fit(treino[feats], treino["y"])
        importancias.append(pd.Series(modelo.get_booster().get_score(importance_type="gain")))
        partes.append(pd.DataFrame({
            "ano": ano,
            "preco": teste["preco"],
            "data_alvo": teste["data_alvo"],
            "preco_alvo": teste["preco_alvo"],
            "y": teste["y"],
            "ingenuo": 0.0,
            "sazonal": teste["y_sazonal"].fillna(0.0),
            "xgboost": modelo.predict(teste[feats]),
            "n_treino": len(treino),
        }))
    importancia = pd.concat(importancias, axis=1).fillna(0).mean(axis=1).sort_values(ascending=False)
    return pd.concat(partes), importancia


def data_alvo_futura(alvo: str, ultima: pd.Timestamp, h: int) -> pd.Timestamp:
    """O h-ésimo pregão do CEPEA depois de `ultima` (calendário B3 + dias sem publicação)."""
    from agro_pipeline.catalogo import SERIES
    from agro_pipeline.quality.checks import dias_esperados

    serie = next(s for s in SERIES if s.codigo == f"cepea.{alvo}")
    proximos = dias_esperados(serie, (ultima + pd.Timedelta(days=1)).date(), (ultima + pd.Timedelta(days=40)).date())
    return proximos[h - 1]


def previsao_futura(df: pd.DataFrame, prev: pd.DataFrame, alvo: str, h: int) -> dict:
    """Treina com todo o histórico de alvo conhecido e prevê a partir do último dia com dado.

    A faixa de 80% vem dos erros do próprio XGBoost no teste dos últimos 2 anos (quantis 10% e
    90% de real − previsto, em log-retorno) — sem supor distribuição.
    """
    from xgboost import XGBRegressor

    feats = colunas_features(df)
    treino = df[~df["excluida"] & df["y"].notna()]
    ultima = df.index[-1]
    modelo = XGBRegressor(**PARAMS_XGB).fit(treino[feats], treino["y"])
    ret = float(modelo.predict(df.loc[[ultima], feats])[0])

    recentes = prev[prev["data_alvo"] >= prev["data_alvo"].max() - JANELA_ERROS]
    q_inf, q_sup = (recentes["y"] - recentes["xgboost"]).quantile(list(FAIXA))
    preco = float(df.loc[ultima, "preco"])
    sazonal = df.loc[ultima, "y_sazonal"]
    return {
        "data": ultima,
        "data_alvo": data_alvo_futura(alvo, ultima, h),
        "preco": preco,
        "prev_ingenuo": preco,
        "prev_sazonal": preco * float(np.exp(sazonal)) if pd.notna(sazonal) else None,
        "prev_xgboost": preco * float(np.exp(ret)),
        "prev_xgboost_inf": preco * float(np.exp(ret + q_inf)),
        "prev_xgboost_sup": preco * float(np.exp(ret + q_sup)),
        "n_treino": len(treino),
    }


def metricas(prev: pd.DataFrame) -> pd.DataFrame:
    """MAE/RMSE em R$, MAPE em %, acerto de direção e MAE relativo ao ingênuo."""
    linhas = []
    for m in MODELOS:
        previsto = prev["preco"] * np.exp(prev[m])
        erro = previsto - prev["preco_alvo"]
        mudou = prev["y"] != 0
        linhas.append({
            "modelo": m,
            "MAE": erro.abs().mean(),
            "RMSE": np.sqrt((erro ** 2).mean()),
            "MAPE_%": 100 * (erro.abs() / prev["preco_alvo"]).mean(),
            "acerto_direcao_%": (100 * (np.sign(prev.loc[mudou, m]) == np.sign(prev.loc[mudou, "y"])).mean()
                                 if m != "ingenuo" else np.nan),
        })
    out = pd.DataFrame(linhas).set_index("modelo")
    out["MAE_rel_ingenuo"] = out["MAE"] / out.loc["ingenuo", "MAE"]
    return out


def mae_por_ano(prev: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame({
        ano: {m: (g["preco"] * np.exp(g[m]) - g["preco_alvo"]).abs().mean() for m in MODELOS}
        for ano, g in prev.groupby("ano")
    }).T


def executar(ds: pd.DataFrame, saida: Path) -> list[Rodada]:
    saida.mkdir(parents=True, exist_ok=True)
    anos = list(range(PRIMEIRO_ANO_TESTE, ds.index.max().year + 1))
    rodadas = []
    for alvo in ALVOS:
        for h in HORIZONTES:
            df = montar_dados(ds, alvo, h)
            prev, imp = walk_forward(df, anos)
            rodadas.append(Rodada(alvo, h, prev, imp, previsao_futura(df, prev, alvo, h)))
    _gravar(ds, rodadas, saida)
    return rodadas


# Saídas ----------------------------------------------------------------------------------

def _fmt(df: pd.DataFrame, casas: int = 2) -> str:
    return df.round(casas).to_markdown()


def _tabela_resumo(resumo: pd.DataFrame) -> str:
    t = resumo.round({"MAE": 3, "RMSE": 3, "MAPE_%": 2, "acerto_direcao_%": 1, "MAE_rel_ingenuo": 3})
    t = t.astype(object).where(t.notna(), "—").reset_index()
    t.columns = ["produto", "horizonte", "modelo", "MAE (R$)", "RMSE (R$)", "MAPE (%)",
                 "acerto de direção (%)", "MAE ÷ ingênuo"]
    t["modelo"] = t["modelo"].map(NOME_MODELO)
    return t.to_markdown(index=False)


def _gravar(ds: pd.DataFrame, rodadas: list[Rodada], saida: Path) -> None:
    from agro_pipeline.ml import graficos

    csv = ds.to_csv().encode("utf-8")
    hash_ds = hashlib.sha256(csv).hexdigest()[:16]

    resumo = pd.concat({(r.alvo, f"h={r.h}"): metricas(r.previsoes) for r in rodadas})
    resumo.to_csv(saida / "metricas.csv")
    pd.concat({(r.alvo, r.h): r.previsoes for r in rodadas}).to_csv(saida / "previsoes.csv")

    graficos.mae_relativo_por_ano({(r.alvo, r.h): mae_por_ano(r.previsoes) for r in rodadas},
                                  saida / "fig_mae_relativo_por_ano.png")
    h5 = {r.alvo: r for r in rodadas if r.h == 5}
    graficos.previsao_recente({a: r.previsoes for a, r in h5.items()}, 5, saida / "fig_previsao_recente_h5.png")
    graficos.importancia({a: r.importancia for a, r in h5.items()}, 5, saida / "fig_importancia_h5.png")
    for antiga in ("fig_previsao_recente_soja_h5.png", "fig_importancia_soja_h5.png"):
        (saida / antiga).unlink(missing_ok=True)

    por_ano = pd.concat({
        f"{r.alvo} h={r.h}": (lambda m: m["xgboost"] / m["ingenuo"])(mae_por_ano(r.previsoes)) for r in rodadas
    }, axis=1)
    importancias = pd.concat({a: (100 * r.importancia / r.importancia.sum()).head(10) for a, r in h5.items()}, axis=1)
    linhas = [
        "# Experimento de validação — resultados",
        "",
        f"Gerado em {date.today():%d/%m/%Y} por `python -m agro_pipeline experimento`.",
        f"Dataset: `vw_dataset_diario`, {ds.index.min():%d/%m/%Y} → {ds.index.max():%d/%m/%Y}, "
        f"{len(ds)} dias, sha256 (CSV) `{hash_ds}`.",
        "",
        "## Desenho",
        "",
        f"- Alvos: preço à vista CEPEA de soja e milho, {', '.join(f'h = {h}' for h in HORIZONTES)} pregões à frente.",
        "- Modelos preveem o log-retorno; preço previsto = preço de hoje × exp(retorno previsto).",
        f"- Walk-forward anual: cada ano de {PRIMEIRO_ANO_TESTE} em diante é previsto por um modelo treinado só com "
        "linhas cujo alvo termina antes de 1º de janeiro daquele ano.",
        "- Features no dia t: retornos do próprio preço (1, 5, 10, 20 pregões), distância às médias de 20 e 60, "
        "volatilidade de 20, retornos do outro grão e do dólar PTAX, mês (seno/cosseno) e clima nas 3 regiões "
        "(chuva acumulada 30 e 90 dias, temperatura máxima média 30 dias) **com 5 dias de atraso**.",
        "- Excluídos: trecho congelado da soja (29/09/2014 → 26/01/2015, com 100 dias de folga) e vento "
        "(suspeito em Sorriso/MT).",
        f"- XGBoost com parâmetros fixos, sem otimização: `{PARAMS_XGB}`.",
        "",
        "## Métricas no período de teste",
        "",
        "MAE e RMSE em R$/saca; MAE ÷ ingênuo < 1 significa melhor que o ingênuo. O ingênuo não tem acerto de direção (sempre prevê variação zero).",
        "",
        _tabela_resumo(resumo),
        "",
        "## MAE do XGBoost ÷ MAE do ingênuo, por ano de teste",
        "",
        "Abaixo de 1 = XGBoost melhor que o ingênuo naquele ano.",
        "",
        _fmt(por_ano, 3),
        "",
        f"Anos em que o XGBoost venceu o ingênuo: "
        + ", ".join(f"{c}: {(por_ano[c] < 1).sum()}/{por_ano[c].notna().sum()}" for c in por_ano),
        "",
        "## Features mais usadas (h = 5, % do ganho total do XGBoost)",
        "",
        importancias.round(1).astype(object).where(importancias.notna(), "—").to_markdown(),
        "",
        "## Figuras",
        "",
        "![MAE relativo ao ingênuo por ano](fig_mae_relativo_por_ano.png)",
        "",
        "![Previsão recente, h = 5](fig_previsao_recente_h5.png)",
        "",
        "![Importância das features, h = 5](fig_importancia_h5.png)",
        "",
    ]
    (saida / "resultados.md").write_text("\n".join(linhas), encoding="utf-8")
