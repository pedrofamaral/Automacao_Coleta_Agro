import numpy as np
import pandas as pd
import pytest

from agro_pipeline.catalogo import PONTOS_CLIMA
from agro_pipeline.ml.experimento import metricas, particionar
from agro_pipeline.ml.features import LAG_CLIMA, colunas_features, montar_dados


@pytest.fixture
def ds():
    """vw_dataset_diario sintético: preços só em dias úteis, clima todo dia."""
    dias = pd.date_range("2016-01-01", "2020-12-31", freq="D")
    rng = np.random.default_rng(1)
    uteis = dias.dayofweek < 5
    out = pd.DataFrame(index=dias)
    for col, base in (("cepea_soja", 100), ("cepea_milho", 50), ("bcb_ptax_venda", 4)):
        s = base * np.exp(np.cumsum(rng.normal(0, 0.01, len(dias))))
        out[col] = np.where(uteis, s, np.nan)
    for p in PONTOS_CLIMA:
        out[f"nasa_{p}_precip_mm"] = rng.gamma(0.5, 8, len(dias))
        out[f"nasa_{p}_temp_max"] = 30 + rng.normal(0, 2, len(dias))
    return out


T0 = pd.Timestamp("2019-06-14")  # uma sexta-feira


def test_features_do_dia_t_nao_mudam_se_o_futuro_mudar(ds):
    antes = montar_dados(ds, "soja", 5)
    futuro = ds.copy()
    futuro.loc[futuro.index > T0] *= 3  # preços, dólar e clima depois de t0 mudam muito
    depois = montar_dados(futuro, "soja", 5)
    feats = colunas_features(antes)
    pd.testing.assert_frame_equal(antes.loc[:T0, feats], depois.loc[:T0, feats])
    # o alvo de t0 olha para o futuro, então muda (é o esperado)
    assert antes.loc[T0, "y"] != depois.loc[T0, "y"]


def test_clima_entra_com_atraso(ds):
    antes = montar_dados(ds, "soja", 1)
    recente = ds.copy()
    janela = (recente.index > T0 - pd.Timedelta(days=LAG_CLIMA)) & (recente.index <= T0)
    for p in PONTOS_CLIMA:
        recente.loc[janela, f"nasa_{p}_precip_mm"] = 999.0
    depois = montar_dados(recente, "soja", 1)
    clima = [c for c in colunas_features(antes) if c.startswith(("chuva", "tmax"))]
    pd.testing.assert_series_equal(antes.loc[T0, clima], depois.loc[T0, clima])


def test_alvo_e_o_retorno_h_pregoes_a_frente(ds):
    df = montar_dados(ds, "milho", 5)
    precos = ds["cepea_milho"].dropna()
    i = precos.index.get_loc(T0)
    assert df.loc[T0, "data_alvo"] == precos.index[i + 5]
    assert df.loc[T0, "y"] == pytest.approx(np.log(precos.iloc[i + 5] / precos.iloc[i]))


def test_treino_termina_antes_do_ano_de_teste(ds):
    df = montar_dados(ds, "soja", 5)
    treino, teste = particionar(df, 2019)
    assert treino["data_alvo"].max() < pd.Timestamp("2019-01-01")
    assert set(teste.index.year) == {2019}
    # os últimos dias de 2018 têm alvo em 2019 e por isso ficam fora do treino
    assert treino.index.max() < pd.Timestamp("2018-12-31")


def test_trecho_congelado_da_soja_e_excluido():
    dias = pd.date_range("2014-01-01", "2015-12-31", freq="B")
    ds = pd.DataFrame({"cepea_soja": 60.0, "cepea_milho": 30.0, "bcb_ptax_venda": 2.5}, index=dias)
    for p in PONTOS_CLIMA:
        ds[f"nasa_{p}_precip_mm"] = 1.0
        ds[f"nasa_{p}_temp_max"] = 30.0
    df = montar_dados(ds, "soja", 1)
    assert df.loc["2014-11-03", "excluida"] and df.loc["2015-01-26", "excluida"]
    assert not df.loc["2014-03-03", "excluida"] and not df.loc["2015-09-01", "excluida"]


def test_metricas_ingenuo_e_referencia():
    prev = pd.DataFrame({
        "preco": [100.0, 100.0], "preco_alvo": [110.0, 90.0], "y": np.log([1.1, 0.9]),
        "ingenuo": 0.0, "sazonal": 0.0, "xgboost": np.log([1.1, 0.9]),
    })
    m = metricas(prev)
    assert m.loc["ingenuo", "MAE"] == pytest.approx(10.0)
    assert m.loc["xgboost", "MAE"] == pytest.approx(0.0, abs=1e-9)
    assert m.loc["xgboost", "acerto_direcao_%"] == 100.0
    assert m.loc["ingenuo", "MAE_rel_ingenuo"] == 1.0


def test_kfold_temporal_treina_so_com_o_passado_e_respeita_o_intervalo(ds):
    from agro_pipeline.ml.validacao_cruzada import folds_temporais

    for h in (1, 5):
        df = montar_dados(ds, "soja", h)
        folds = list(folds_temporais(df, h))
        assert len(folds) == 8
        for treino, teste in folds:
            assert treino.index.max() < teste.index.min()
            # nenhum alvo do treino cai dentro do período de teste
            assert treino["data_alvo"].max() < teste.index.min()


def test_kfold_embaralhado_mistura_passado_e_futuro(ds):
    from agro_pipeline.ml.validacao_cruzada import folds_embaralhados

    treino, teste = next(folds_embaralhados(montar_dados(ds, "soja", 5)))
    assert (treino.index > teste.index.min()).any()  # é justamente o vazamento que o estudo mede
    assert treino.index.intersection(teste.index).empty
