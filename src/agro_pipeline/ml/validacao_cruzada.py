"""Validação cruzada k-fold: embaralhada × temporal (estudo pedido pelo orientador).

Mesmos dados, mesmo modelo (XGBoost com PARAMS_XGB), mesmas features e mesma métrica
(MAE do XGBoost ÷ MAE do ingênuo); só muda a forma de separar treino e teste:

- embaralhado: KFold(k, shuffle=True), o k-fold "de livro", que supõe dias independentes.
  Numa série temporal o treino passa a conter dias vizinhos e posteriores a cada dia de teste;
  com h = 5, o alvo de um dia se sobrepõe em 4 pregões ao dos vizinhos. É vazamento.
- temporal: TimeSeriesSplit(k, gap=h): o treino sempre termina antes do teste, com h pregões
  de intervalo, para que nenhum alvo do treino caia dentro do período de teste.
- anual: o walk-forward do experimento (um fold por ano de teste, 2019 em diante).

Como o embaralhado avalia o período inteiro e os outros não, ele também é medido só nos dias
de teste do walk-forward (2019 em diante): mesmos dias avaliados, só muda o que o modelo viu
no treino. A diferença entre os dois é o tamanho do otimismo causado pelo vazamento.

Nada é gravado no banco.
"""

from collections.abc import Iterator
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from agro_pipeline.ml.experimento import ALVOS, HORIZONTES, PARAMS_XGB, PRIMEIRO_ANO_TESTE, particionar
from agro_pipeline.ml.features import colunas_features, montar_dados

K = 8
SEMENTE = 0
ESQUEMAS = ("embaralhado", "temporal", "anual")
NOME_ESQUEMA = {
    "embaralhado": "k-fold embaralhado (KFold, k = 8)",
    "temporal": "k-fold temporal (TimeSeriesSplit, k = 8, intervalo = h)",
    "anual": "walk-forward anual (1 fold por ano, 2019 em diante)",
}

Folds = Iterator[tuple[pd.DataFrame, pd.DataFrame]]


def _validas(df: pd.DataFrame) -> pd.DataFrame:
    return df[~df["excluida"] & df["y"].notna()]


def folds_embaralhados(df: pd.DataFrame, k: int = K, semente: int = SEMENTE) -> Folds:
    from sklearn.model_selection import KFold

    dados = _validas(df)
    for i_treino, i_teste in KFold(k, shuffle=True, random_state=semente).split(dados):
        yield dados.iloc[i_treino], dados.iloc[i_teste]


def folds_temporais(df: pd.DataFrame, h: int, k: int = K) -> Folds:
    from sklearn.model_selection import TimeSeriesSplit

    dados = _validas(df)
    for i_treino, i_teste in TimeSeriesSplit(n_splits=k, gap=h).split(dados):
        yield dados.iloc[i_treino], dados.iloc[i_teste]


def folds_anuais(df: pd.DataFrame, anos: list[int]) -> Folds:
    for ano in anos:
        treino, teste = particionar(df, ano)
        if not teste.empty:
            yield treino, teste


def _erros(teste: pd.DataFrame, ret_previsto: np.ndarray) -> pd.DataFrame:
    """Erro absoluto em R$ do XGBoost e do ingênuo, mais acerto de direção, por dia de teste."""
    previsto = teste["preco"] * np.exp(ret_previsto)
    mudou = teste["y"] != 0
    return pd.DataFrame({
        "erro_xgb": (previsto - teste["preco_alvo"]).abs(),
        "erro_ingenuo": (teste["preco"] - teste["preco_alvo"]).abs(),
        "acertou_direcao": np.where(mudou, np.sign(ret_previsto) == np.sign(teste["y"]), np.nan),
    }, index=teste.index)


def avaliar(df: pd.DataFrame, folds: Folds) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Treina um XGBoost por fold. Devolve (uma linha por fold, erros de cada dia de teste)."""
    from xgboost import XGBRegressor

    feats = colunas_features(df)
    linhas, erros = [], []
    for i, (treino, teste) in enumerate(folds, start=1):
        modelo = XGBRegressor(**PARAMS_XGB).fit(treino[feats], treino["y"])
        e = _erros(teste, modelo.predict(teste[feats])).assign(fold=i)
        erros.append(e)
        linhas.append({
            "fold": i,
            "teste_inicio": teste.index.min().date(),
            "teste_fim": teste.index.max().date(),
            "n_treino": len(treino),
            "n_teste": len(teste),
            # dias de treino posteriores ao início do teste: 0 em qualquer esquema sem vazamento
            "treino_depois_do_teste": int((treino.index > teste.index.min()).sum()),
            "mae_xgb": e["erro_xgb"].mean(),
            "mae_ingenuo": e["erro_ingenuo"].mean(),
            "mae_rel": e["erro_xgb"].mean() / e["erro_ingenuo"].mean(),
            "acerto_direcao_%": 100 * e["acertou_direcao"].mean(),
        })
    return pd.DataFrame(linhas), pd.concat(erros)


def _resumo(folds: pd.DataFrame, erros: pd.DataFrame) -> dict:
    return {
        "mae_rel_agregado": erros["erro_xgb"].mean() / erros["erro_ingenuo"].mean(),
        "mae_rel_media": folds["mae_rel"].mean(),
        "mae_rel_desvio": folds["mae_rel"].std(),
        "folds_vencidos": int((folds["mae_rel"] < 1).sum()),
        "n_folds": len(folds),
        "acerto_direcao_%": 100 * erros["acertou_direcao"].mean(),
        "dias_teste": len(erros),
        "periodo_teste": f"{erros.index.min():%m/%Y} → {erros.index.max():%m/%Y}",
    }


def comparar(ds: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Roda os três esquemas nos 4 casos. Devolve (resumo por caso × esquema, detalhe por fold)."""
    anos = list(range(PRIMEIRO_ANO_TESTE, ds.index.max().year + 1))
    resumo, detalhe = [], []
    for alvo in ALVOS:
        for h in HORIZONTES:
            df = montar_dados(ds, alvo, h)
            esquemas = {
                "embaralhado": folds_embaralhados(df),
                "temporal": folds_temporais(df, h),
                "anual": folds_anuais(df, anos),
            }
            for nome, folds in esquemas.items():
                por_fold, erros = avaliar(df, folds)
                caso = {"produto": alvo, "h": h, "esquema": nome}
                resumo.append(caso | _resumo(por_fold, erros))
                detalhe.append(por_fold.assign(**caso))
                if nome == "embaralhado":
                    # mesmos dias de teste do walk-forward: só muda o que o modelo viu no treino
                    recorte = erros[erros.index.year >= PRIMEIRO_ANO_TESTE]
                    por_ano = (recorte.groupby(recorte.index.year)[["erro_xgb", "erro_ingenuo"]].mean()
                               .assign(mae_rel=lambda t: t["erro_xgb"] / t["erro_ingenuo"]))
                    resumo.append(caso | {"esquema": "embaralhado_2019"}
                                  | _resumo(por_ano, recorte))
    cols = ["produto", "h", "esquema"]
    return pd.DataFrame(resumo).set_index(cols), pd.concat(detalhe)[cols + list(por_fold.columns)]


def _tabela(resumo: pd.DataFrame) -> str:
    nomes = NOME_ESQUEMA | {"embaralhado_2019": "k-fold embaralhado, avaliado só em 2019 em diante"}
    linhas = ["| produto | h | esquema | MAE ÷ ingênuo (agregado) | média ± desvio entre folds "
              "| folds vencidos | acerto de direção | dias de teste |",
              "|---|---|---|---|---|---|---|---|"]
    for (produto, h, esquema), r in resumo.iterrows():
        linhas.append(
            f"| {produto} | {h} | {nomes[esquema]} | {r['mae_rel_agregado']:.3f} "
            f"| {r['mae_rel_media']:.3f} ± {r['mae_rel_desvio']:.3f} "
            f"| {r['folds_vencidos']}/{r['n_folds']} | {r['acerto_direcao_%']:.1f}% "
            f"| {r['dias_teste']} ({r['periodo_teste']}) |")
    return "\n".join(linhas)


def gravar(ds: pd.DataFrame, resumo: pd.DataFrame, detalhe: pd.DataFrame, saida: Path) -> None:
    from agro_pipeline.ml import graficos

    saida.mkdir(parents=True, exist_ok=True)
    resumo.to_csv(saida / "kfold_resumo.csv")
    detalhe.to_csv(saida / "kfold_folds.csv", index=False)
    graficos.kfold(resumo, saida / "fig_kfold.png")

    ganho = 100 * (1 - resumo["mae_rel_agregado"])  # redução do erro em relação ao ingênuo, em %
    prometido = ganho.xs("embaralhado_2019", level="esquema")
    medido = ganho.xs("anual", level="esquema")
    linhas = [
        "# Validação cruzada k-fold: embaralhada × temporal",
        "",
        f"Gerado em {date.today():%d/%m/%Y} por `python -m agro_pipeline kfold`. "
        f"Dataset: `vw_dataset_diario`, {ds.index.min():%d/%m/%Y} → {ds.index.max():%d/%m/%Y}. "
        "Os números do walk-forward podem diferir na terceira casa decimal dos da execução diária no "
        "GitHub Actions (ambiente e versões de biblioteca diferentes); a comparação entre esquemas vale "
        "porque todos rodam no mesmo ambiente.",
        "",
        "## Desenho",
        "",
        "Mesmos dados, features, modelo (XGBoost com os parâmetros fixos do experimento) e métrica; "
        "só muda a separação entre treino e teste:",
        "",
        "- **k-fold embaralhado** (`KFold(8, shuffle=True)`): o k-fold padrão, que supõe dias "
        "independentes. O treino contém dias vizinhos e **posteriores** a cada dia de teste.",
        "- **k-fold temporal** (`TimeSeriesSplit(8, gap=h)`): o treino sempre termina h pregões antes "
        "do teste (nenhum alvo do treino invade o teste). Janela de treino expansiva.",
        "- **walk-forward anual**: o esquema do experimento, um fold por ano de teste de 2019 em diante.",
        "- O embaralhado também é medido **só nos dias de 2019 em diante** (os mesmos do walk-forward): "
        "mesmos dias avaliados, só muda o que o modelo viu no treino.",
        "",
        "MAE ÷ ingênuo < 1 significa que o XGBoost errou menos que \"amanhã = hoje\". "
        "\"Agregado\" = MAE de todos os dias de teste juntos; \"média ± desvio\" = entre os folds "
        "(no recorte de 2019 em diante, entre os anos).",
        "",
        "## Resultados",
        "",
        _tabela(resumo),
        "",
        "## Leitura",
        "",
        "Redução do erro em relação ao ingênuo nos **mesmos dias de teste** (2019 em diante): "
        "prometida pelo k-fold embaralhado × medida pelo walk-forward.",
        "",
        "| produto | h | embaralhado promete | walk-forward mede | diferença (pontos) |",
        "|---|---|---|---|---|",
        *(f"| {p} | {h} | {prometido[(p, h)]:+.1f}% | {medido[(p, h)]:+.1f}% "
          f"| {prometido[(p, h)] - medido[(p, h)]:.1f} |" for p, h in prometido.index),
        "",
        "Com h = 5 o alvo de um dia se sobrepõe em 4 pregões ao dos vizinhos, que estão no treino do "
        "embaralhado: é aí que o vazamento pesa. Com h = 1 a sobreposição some e a diferença fica pequena.",
        "",
        "Conferência de vazamento: dias de treino posteriores ao início do teste, somados em todos os "
        "folds do temporal e do anual = "
        + str(int(detalhe.loc[detalhe["esquema"] != "embaralhado", "treino_depois_do_teste"].sum()))
        + ". No embaralhado, em média "
        + f"{detalhe.loc[detalhe['esquema'] == 'embaralhado', 'treino_depois_do_teste'].mean():.0f}"
        + " por fold (o treino cobre o período inteiro).",
        "",
        "![MAE ÷ ingênuo por esquema de validação](fig_kfold.png)",
        "",
        "## Folds do k-fold temporal",
        "",
        detalhe[detalhe["esquema"] == "temporal"]
        .drop(columns=["esquema", "treino_depois_do_teste"]).round(3).to_markdown(index=False),
        "",
    ]
    (saida / "resultados_kfold.md").write_text("\n".join(linhas), encoding="utf-8")
