"""Features e alvo do experimento de validação, montados a partir de vw_dataset_diario.

Regra central: a linha do dia t só usa informação disponível até t (sem vazamento).
- Preços e dólar: até o próprio dia t (CEPEA publica à tarde, PTAX por volta das 13h).
- Clima: com LAG_CLIMA dias de atraso, que é o que a NASA POWER de fato disponibiliza no dia t.
- Alvo: log-retorno do preço entre t e t+h (h dias de negociação à frente).
"""

import numpy as np
import pandas as pd

from agro_pipeline.catalogo import PONTOS_CLIMA

PRECO = {"soja": "cepea_soja", "milho": "cepea_milho"}
DOLAR = "bcb_ptax_venda"
LAG_CLIMA = 5  # dias corridos
DIAS_ANO = 252  # dias de negociação num ano, para o baseline sazonal

# Trecho em que a soja em R$ ficou congelada na fonte (achado da checagem valores_repetidos).
# Excluído com folga: as features olham até 60 pregões para trás.
CONGELADO = (pd.Timestamp("2014-09-29"), pd.Timestamp("2015-01-26"))
FOLGA_CONGELADO = pd.Timedelta(days=100)

# Vento de Sorriso/MT é suspeito (mediana 0,08 m/s): fica fora; o experimento só usa chuva
# e temperatura máxima.


def _log_ret(s: pd.Series, n: int) -> pd.Series:
    return np.log(s / s.shift(n))


def features_clima(ds: pd.DataFrame) -> pd.DataFrame:
    """Agregados de clima em dias corridos, defasados em LAG_CLIMA dias."""
    out = {}
    for ponto in PONTOS_CLIMA:
        chuva = ds[f"nasa_{ponto}_precip_mm"]
        tmax = ds[f"nasa_{ponto}_temp_max"]
        out[f"chuva30_{ponto}"] = chuva.rolling(30, min_periods=25).sum()
        out[f"chuva90_{ponto}"] = chuva.rolling(90, min_periods=80).sum()
        out[f"tmax30_{ponto}"] = tmax.rolling(30, min_periods=25).mean()
    return pd.DataFrame(out, index=ds.index).shift(LAG_CLIMA)


def montar_dados(ds: pd.DataFrame, alvo: str, h: int) -> pd.DataFrame:
    """Uma linha por pregão do produto-alvo: features no dia t, alvo em t+h e baselines.

    ds: vw_dataset_diario com índice de datas (dias corridos).
    """
    outro = "milho" if alvo == "soja" else "soja"
    base = ds[PRECO[alvo]].dropna()
    datas = base.index

    # séries de outras fontes "como estavam" no dia t (último valor conhecido)
    dolar = ds[DOLAR].ffill().reindex(datas)
    preco_outro = ds[PRECO[outro]].ffill().reindex(datas)
    clima = features_clima(ds).reindex(datas)

    df = pd.DataFrame(index=datas)
    df["preco"] = base
    for n in (1, 5, 10, 20):
        df[f"ret{n}"] = _log_ret(base, n)
    df["dist_mm20"] = np.log(base / base.rolling(20).mean())
    df["dist_mm60"] = np.log(base / base.rolling(60).mean())
    df["vol20"] = df["ret1"].rolling(20).std()
    for n in (5, 20):
        df[f"ret{n}_{outro}"] = _log_ret(preco_outro, n)
    for n in (1, 5, 20):
        df[f"ret{n}_dolar"] = _log_ret(dolar, n)
    df["mes_sin"] = np.sin(2 * np.pi * datas.month / 12)
    df["mes_cos"] = np.cos(2 * np.pi * datas.month / 12)
    df = df.join(clima)

    # alvo: h pregões à frente na própria série do produto
    df["data_alvo"] = pd.Series(datas, index=datas).shift(-h)
    df["preco_alvo"] = base.shift(-h)
    df["y"] = np.log(df["preco_alvo"] / df["preco"])
    # baseline sazonal: a variação de h pregões no mesmo ponto do ano anterior
    df["y_sazonal"] = np.log(base.shift(DIAS_ANO - h) / base.shift(DIAS_ANO))

    inicio, fim = CONGELADO[0] - FOLGA_CONGELADO, CONGELADO[1] + FOLGA_CONGELADO
    df["excluida"] = (df.index >= inicio) & (df.index <= fim)
    return df


def colunas_features(df: pd.DataFrame) -> list[str]:
    fora = {"preco", "data_alvo", "preco_alvo", "y", "y_sazonal", "excluida"}
    return [c for c in df.columns if c not in fora]


NOME_FEATURE = {
    "ret1": "retorno 1 pregão", "ret5": "retorno 5 pregões", "ret10": "retorno 10 pregões",
    "ret20": "retorno 20 pregões", "dist_mm20": "distância à média 20", "dist_mm60": "distância à média 60",
    "vol20": "volatilidade 20", "ret5_milho": "milho: retorno 5", "ret20_milho": "milho: retorno 20",
    "ret5_soja": "soja: retorno 5", "ret20_soja": "soja: retorno 20", "ret1_dolar": "dólar: retorno 1",
    "ret5_dolar": "dólar: retorno 5", "ret20_dolar": "dólar: retorno 20", "mes_sin": "mês (seno)",
    "mes_cos": "mês (cosseno)",
}
NOME_PONTO = {"sorriso_mt": "Sorriso/MT", "rio_verde_go": "Rio Verde/GO", "cascavel_pr": "Cascavel/PR"}


def nome_feature(f: str) -> str:
    """Nome legível da feature (gráficos do relatório e painel)."""
    for prefixo, rotulo in (("chuva30_", "chuva 30d"), ("chuva90_", "chuva 90d"), ("tmax30_", "temp. máx. 30d")):
        if f.startswith(prefixo):
            return f"{rotulo} {NOME_PONTO[f.removeprefix(prefixo)]}"
    return NOME_FEATURE.get(f, f)
