"""Grava os resultados do experimento no banco (tabelas ml_*), lidos pela página Previsão."""

import hashlib
import json

import numpy as np
import pandas as pd
from sqlalchemy import Connection, text

from agro_pipeline import config
from agro_pipeline.ml.experimento import (
    ALVOS, HORIZONTES, MODELOS, PARAMS_XGB, PRIMEIRO_ANO_TESTE, Rodada, mae_por_ano, metricas,
)


def _num(v):
    return None if v is None or (isinstance(v, float) and np.isnan(v)) else float(v)


def gravar(conn: Connection, ds: pd.DataFrame, rodadas: list[Rodada]) -> int:
    execucao_id = conn.execute(
        text("""
            INSERT INTO ml_execucao (ambiente, versao_codigo, parametros, dataset_inicio, dataset_fim, dataset_hash)
            VALUES (:ambiente, :versao, CAST(:parametros AS jsonb), :inicio, :fim, :hash)
            RETURNING id
        """),
        {
            "ambiente": config.ambiente(),
            "versao": config.versao_codigo(),
            "parametros": json.dumps({
                "xgboost": PARAMS_XGB, "horizontes": list(HORIZONTES), "produtos": list(ALVOS),
                "primeiro_ano_teste": PRIMEIRO_ANO_TESTE,
            }),
            "inicio": ds.index.min().date(),
            "fim": ds.index.max().date(),
            "hash": hashlib.sha256(ds.to_csv().encode("utf-8")).hexdigest()[:16],
        },
    ).scalar_one()

    previsoes, metricas_linhas, importancias = [], [], []
    for r in rodadas:
        chave = {"ml_execucao_id": execucao_id, "produto": r.alvo, "horizonte": r.h}
        p = r.previsoes
        for t, linha in p.iterrows():
            previsoes.append({
                **chave, "tipo": "teste", "data": t.date(), "data_alvo": linha["data_alvo"].date(),
                "ano_teste": int(linha["ano"]), "preco": linha["preco"], "preco_alvo": linha["preco_alvo"],
                "prev_ingenuo": linha["preco"],
                "prev_sazonal": linha["preco"] * np.exp(linha["sazonal"]),
                "prev_xgboost": linha["preco"] * np.exp(linha["xgboost"]),
                "prev_xgboost_inf": None, "prev_xgboost_sup": None,
            })
        if r.futuro:
            f = r.futuro
            previsoes.append({
                **chave, "tipo": "futuro", "data": f["data"].date(), "data_alvo": f["data_alvo"].date(),
                "ano_teste": None, "preco": f["preco"], "preco_alvo": None,
                **{k: _num(f[k]) for k in ("prev_ingenuo", "prev_sazonal", "prev_xgboost",
                                           "prev_xgboost_inf", "prev_xgboost_sup")},
            })

        geral = metricas(p)
        for modelo in MODELOS:
            m = geral.loc[modelo]
            metricas_linhas.append({
                **chave, "modelo": modelo, "ano": None, "mae": m["MAE"], "rmse": m["RMSE"], "mape": m["MAPE_%"],
                "acerto_direcao": _num(m["acerto_direcao_%"]), "mae_rel_ingenuo": m["MAE_rel_ingenuo"],
            })
        for ano, mae in mae_por_ano(p).iterrows():
            for modelo in MODELOS:
                metricas_linhas.append({
                    **chave, "modelo": modelo, "ano": int(ano), "mae": mae[modelo], "rmse": None, "mape": None,
                    "acerto_direcao": None, "mae_rel_ingenuo": mae[modelo] / mae["ingenuo"],
                })
        pct = 100 * r.importancia / r.importancia.sum()
        importancias += [{**chave, "feature": f, "ganho_pct": float(v)} for f, v in pct.items()]

    conn.execute(text("""
        INSERT INTO ml_previsao (ml_execucao_id, produto, horizonte, tipo, data, data_alvo, ano_teste, preco,
                                 preco_alvo, prev_ingenuo, prev_sazonal, prev_xgboost, prev_xgboost_inf,
                                 prev_xgboost_sup)
        VALUES (:ml_execucao_id, :produto, :horizonte, :tipo, :data, :data_alvo, :ano_teste, :preco,
                :preco_alvo, :prev_ingenuo, :prev_sazonal, :prev_xgboost, :prev_xgboost_inf, :prev_xgboost_sup)
    """), previsoes)
    conn.execute(text("""
        INSERT INTO ml_metrica (ml_execucao_id, produto, horizonte, modelo, ano, mae, rmse, mape,
                                acerto_direcao, mae_rel_ingenuo)
        VALUES (:ml_execucao_id, :produto, :horizonte, :modelo, :ano, :mae, :rmse, :mape,
                :acerto_direcao, :mae_rel_ingenuo)
    """), metricas_linhas)
    conn.execute(text("""
        INSERT INTO ml_importancia (ml_execucao_id, produto, horizonte, feature, ganho_pct)
        VALUES (:ml_execucao_id, :produto, :horizonte, :feature, :ganho_pct)
    """), importancias)
    # previsões de teste de execuções antigas são recalculadas a cada dia: guarda só a última
    # (as previsões 'futuro' ficam, para comparar depois com o que aconteceu)
    conn.execute(text("DELETE FROM ml_previsao WHERE tipo = 'teste' AND ml_execucao_id < :id"), {"id": execucao_id})
    return execucao_id
