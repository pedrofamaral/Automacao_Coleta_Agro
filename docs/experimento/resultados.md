# Experimento de validação — resultados

Gerado em 14/10/2026 por `python -m agro_pipeline experimento`.
Dataset: `vw_dataset_diario`, 01/01/2004 → 14/10/2026, 8323 dias, sha256 (CSV) `af8597062101bc9c`.

## Desenho

- Alvos: preço à vista CEPEA de soja e milho, h = 1, h = 5 pregões à frente.
- Modelos preveem o log-retorno; preço previsto = preço de hoje × exp(retorno previsto).
- Walk-forward anual: cada ano de 2019 em diante é previsto por um modelo treinado só com linhas cujo alvo termina antes de 1º de janeiro daquele ano.
- Features no dia t: retornos do próprio preço (1, 5, 10, 20 pregões), distância às médias de 20 e 60, volatilidade de 20, retornos do outro grão e do dólar PTAX, mês (seno/cosseno) e clima nas 3 regiões (chuva acumulada 30 e 90 dias, temperatura máxima média 30 dias) **com 5 dias de atraso**.
- Excluídos: trecho congelado da soja (29/09/2014 → 26/01/2015, com 100 dias de folga) e vento (suspeito em Sorriso/MT).
- XGBoost com parâmetros fixos, sem otimização: `{'n_estimators': 400, 'max_depth': 3, 'learning_rate': 0.03, 'subsample': 0.8, 'colsample_bytree': 0.8, 'min_child_weight': 5, 'random_state': 0, 'n_jobs': 4}`.

## Métricas no período de teste

MAE e RMSE em R$/saca; MAE ÷ ingênuo < 1 significa melhor que o ingênuo. O ingênuo não tem acerto de direção (sempre prevê variação zero).

| produto   | horizonte   | modelo                  |   MAE (R$) |   RMSE (R$) |   MAPE (%) | acerto de direção (%)   |   MAE ÷ ingênuo |
|:----------|:------------|:------------------------|-----------:|------------:|-----------:|:------------------------|----------------:|
| soja      | h=1         | Ingênuo (amanhã = hoje) |      1.035 |       1.483 |       0.72 | —                       |           1     |
| soja      | h=1         | Sazonal (ano anterior)  |      1.541 |       2.129 |       1.08 | 49.2                    |           1.49  |
| soja      | h=1         | XGBoost                 |      1.054 |       1.51  |       0.74 | 53.0                    |           1.018 |
| soja      | h=5         | Ingênuo (amanhã = hoje) |      2.622 |       3.641 |       1.83 | —                       |           1     |
| soja      | h=5         | Sazonal (ano anterior)  |      3.913 |       5.294 |       2.73 | 50.8                    |           1.493 |
| soja      | h=5         | XGBoost                 |      2.734 |       3.781 |       1.94 | 53.4                    |           1.043 |
| milho     | h=1         | Ingênuo (amanhã = hoje) |      0.367 |       0.526 |       0.55 | —                       |           1     |
| milho     | h=1         | Sazonal (ano anterior)  |      0.552 |       0.766 |       0.82 | 55.2                    |           1.504 |
| milho     | h=1         | XGBoost                 |      0.344 |       0.484 |       0.52 | 63.2                    |           0.938 |
| milho     | h=5         | Ingênuo (amanhã = hoje) |      1.287 |       1.784 |       1.91 | —                       |           1     |
| milho     | h=5         | Sazonal (ano anterior)  |      1.846 |       2.539 |       2.71 | 57.0                    |           1.435 |
| milho     | h=5         | XGBoost                 |      1.183 |       1.62  |       1.76 | 65.6                    |           0.919 |

## MAE do XGBoost ÷ MAE do ingênuo, por ano de teste

Abaixo de 1 = XGBoost melhor que o ingênuo naquele ano.

|      |   soja h=1 |   soja h=5 |   milho h=1 |   milho h=5 |
|-----:|-----------:|-----------:|------------:|------------:|
| 2019 |      1.053 |      1.236 |       0.988 |       0.931 |
| 2020 |      1.032 |      1.043 |       0.867 |       0.834 |
| 2021 |      1.004 |      0.986 |       0.939 |       0.896 |
| 2022 |      1.026 |      1.027 |       0.994 |       1.013 |
| 2023 |      1.012 |      1.087 |       0.954 |       1.02  |
| 2024 |      1.018 |      1.073 |       0.942 |       0.976 |
| 2025 |      1.015 |      1.059 |       0.922 |       0.875 |
| 2026 |      0.988 |      0.929 |       0.906 |       0.815 |

Anos em que o XGBoost venceu o ingênuo: soja h=1: 1/8, soja h=5: 2/8, milho h=1: 8/8, milho h=5: 6/8

## Features mais usadas (h = 5, % do ganho total do XGBoost)

|                      | soja   | milho   |
|:---------------------|:-------|:--------|
| mes_cos              | 6.9    | —       |
| chuva90_rio_verde_go | 5.7    | —       |
| chuva90_cascavel_pr  | 5.6    | —       |
| chuva30_sorriso_mt   | 5.1    | —       |
| vol20                | 5.1    | —       |
| chuva30_rio_verde_go | 5.1    | —       |
| tmax30_cascavel_pr   | 5.0    | 3.0     |
| tmax30_rio_verde_go  | 5.0    | —       |
| ret5_milho           | 4.5    | —       |
| mes_sin              | 4.5    | 5.6     |
| ret5                 | —      | 21.6    |
| ret1                 | —      | 11.0    |
| ret10                | —      | 9.3     |
| ret5_soja            | —      | 4.3     |
| ret20                | —      | 3.4     |
| ret20_soja           | —      | 3.3     |
| tmax30_sorriso_mt    | —      | 3.2     |
| dist_mm20            | —      | 3.1     |

## Figuras

![MAE relativo ao ingênuo por ano](fig_mae_relativo_por_ano.png)

![Previsão recente, h = 5](fig_previsao_recente_h5.png)

![Importância das features, h = 5](fig_importancia_h5.png)
