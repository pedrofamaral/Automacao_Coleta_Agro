# Validação cruzada k-fold: embaralhada × temporal

Gerado em 14/12/2026 por `python -m agro_pipeline kfold`. Dataset: `vw_dataset_diario`, 01/01/2004 → 11/12/2026. Os números do walk-forward podem diferir na terceira casa decimal dos da execução diária no GitHub Actions (ambiente e versões de biblioteca diferentes); a comparação entre esquemas vale porque todos rodam no mesmo ambiente.

## Desenho

Mesmos dados, features, modelo (XGBoost com os parâmetros fixos do experimento) e métrica; só muda a separação entre treino e teste:

- **k-fold embaralhado** (`KFold(8, shuffle=True)`): o k-fold padrão, que supõe dias independentes. O treino contém dias vizinhos e **posteriores** a cada dia de teste.
- **k-fold temporal** (`TimeSeriesSplit(8, gap=h)`): o treino sempre termina h pregões antes do teste (nenhum alvo do treino invade o teste). Janela de treino expansiva.
- **walk-forward anual**: o esquema do experimento, um fold por ano de teste de 2019 em diante.
- O embaralhado também é medido **só nos dias de 2019 em diante** (os mesmos do walk-forward): mesmos dias avaliados, só muda o que o modelo viu no treino.

MAE ÷ ingênuo < 1 significa que o XGBoost errou menos que "amanhã = hoje". "Agregado" = MAE de todos os dias de teste juntos; "média ± desvio" = entre os folds (no recorte de 2019 em diante, entre os anos).

## Resultados

| produto | h | esquema | MAE ÷ ingênuo (agregado) | média ± desvio entre folds | folds vencidos | acerto de direção | dias de teste |
|---|---|---|---|---|---|---|---|
| soja | 1 | k-fold embaralhado (KFold, k = 8) | 1.019 | 1.020 ± 0.017 | 0/8 | 53.8% | 4954 (03/2006 → 12/2026) |
| soja | 1 | k-fold embaralhado, avaliado só em 2019 em diante | 1.005 | 1.000 ± 0.028 | 6/8 | 54.3% | 1983 (01/2019 → 12/2026) |
| soja | 1 | k-fold temporal (TimeSeriesSplit, k = 8, intervalo = h) | 1.064 | 1.093 ± 0.091 | 0/8 | 52.1% | 4400 (06/2008 → 12/2026) |
| soja | 1 | walk-forward anual (1 fold por ano, 2019 em diante) | 1.018 | 1.020 ± 0.017 | 1/8 | 52.9% | 1983 (01/2019 → 12/2026) |
| soja | 5 | k-fold embaralhado (KFold, k = 8) | 0.884 | 0.884 ± 0.005 | 8/8 | 66.5% | 4950 (03/2006 → 12/2026) |
| soja | 5 | k-fold embaralhado, avaliado só em 2019 em diante | 0.893 | 0.904 ± 0.055 | 8/8 | 64.2% | 1979 (01/2019 → 12/2026) |
| soja | 5 | k-fold temporal (TimeSeriesSplit, k = 8, intervalo = h) | 1.108 | 1.142 ± 0.115 | 0/8 | 52.7% | 4400 (06/2008 → 12/2026) |
| soja | 5 | walk-forward anual (1 fold por ano, 2019 em diante) | 1.045 | 1.061 ± 0.081 | 2/8 | 53.1% | 1979 (01/2019 → 12/2026) |
| milho | 1 | k-fold embaralhado (KFold, k = 8) | 0.918 | 0.918 ± 0.024 | 8/8 | 65.5% | 5351 (08/2004 → 12/2026) |
| milho | 1 | k-fold embaralhado, avaliado só em 2019 em diante | 0.919 | 0.924 ± 0.049 | 8/8 | 64.5% | 1983 (01/2019 → 12/2026) |
| milho | 1 | k-fold temporal (TimeSeriesSplit, k = 8, intervalo = h) | 0.958 | 0.965 ± 0.040 | 7/8 | 62.7% | 4752 (12/2006 → 12/2026) |
| milho | 1 | walk-forward anual (1 fold por ano, 2019 em diante) | 0.940 | 0.943 ± 0.040 | 8/8 | 63.3% | 1983 (01/2019 → 12/2026) |
| milho | 5 | k-fold embaralhado (KFold, k = 8) | 0.764 | 0.764 ± 0.012 | 8/8 | 73.8% | 5347 (08/2004 → 12/2026) |
| milho | 5 | k-fold embaralhado, avaliado só em 2019 em diante | 0.787 | 0.796 ± 0.069 | 8/8 | 70.7% | 1979 (01/2019 → 12/2026) |
| milho | 5 | k-fold temporal (TimeSeriesSplit, k = 8, intervalo = h) | 0.925 | 0.933 ± 0.089 | 6/8 | 65.3% | 4752 (12/2006 → 12/2026) |
| milho | 5 | walk-forward anual (1 fold por ano, 2019 em diante) | 0.922 | 0.927 ± 0.070 | 6/8 | 65.5% | 1979 (01/2019 → 12/2026) |

## Leitura

Redução do erro em relação ao ingênuo nos **mesmos dias de teste** (2019 em diante): prometida pelo k-fold embaralhado × medida pelo walk-forward.

| produto | h | embaralhado promete | walk-forward mede | diferença (pontos) |
|---|---|---|---|---|
| soja | 1 | -0.5% | -1.8% | 1.4 |
| soja | 5 | +10.7% | -4.5% | 15.2 |
| milho | 1 | +8.1% | +6.0% | 2.1 |
| milho | 5 | +21.3% | +7.8% | 13.5 |

Com h = 5 o alvo de um dia se sobrepõe em 4 pregões ao dos vizinhos, que estão no treino do embaralhado: é aí que o vazamento pesa. Com h = 1 a sobreposição some e a diferença fica pequena.

Conferência de vazamento: dias de treino posteriores ao início do teste, somados em todos os folds do temporal e do anual = 0. No embaralhado, em média 4501 por fold (o treino cobre o período inteiro).

![MAE ÷ ingênuo por esquema de validação](fig_kfold.png)

## Folds do k-fold temporal

| produto   |   h |   fold | teste_inicio   | teste_fim   |   n_treino |   n_teste |   mae_xgb |   mae_ingenuo |   mae_rel |   acerto_direcao_% |
|:----------|----:|-------:|:---------------|:------------|-----------:|----------:|----------:|--------------:|----------:|-------------------:|
| soja      |   1 |      1 | 2008-06-10     | 2010-08-18  |        553 |       550 |     0.494 |         0.454 |     1.088 |             50.749 |
| soja      |   1 |      2 | 2010-08-19     | 2012-10-29  |       1103 |       550 |     0.517 |         0.407 |     1.271 |             54.878 |
| soja      |   1 |      3 | 2012-10-30     | 2015-11-27  |       1653 |       550 |     0.578 |         0.49  |     1.18  |             54.79  |
| soja      |   1 |      4 | 2015-11-30     | 2018-02-15  |       2203 |       550 |     0.55  |         0.507 |     1.086 |             50.183 |
| soja      |   1 |      5 | 2018-02-16     | 2020-04-30  |       2753 |       550 |     0.583 |         0.544 |     1.071 |             50.365 |
| soja      |   1 |      6 | 2020-05-04     | 2022-07-14  |       3303 |       550 |     1.533 |         1.524 |     1.006 |             53.005 |
| soja      |   1 |      7 | 2022-07-15     | 2024-09-24  |       3853 |       550 |     1.136 |         1.101 |     1.032 |             52.095 |
| soja      |   1 |      8 | 2024-09-25     | 2026-12-10  |       4403 |       550 |     0.78  |         0.775 |     1.007 |             52.285 |
| soja      |   5 |      1 | 2008-06-04     | 2010-08-12  |        545 |       550 |     1.318 |         1.169 |     1.128 |             52.747 |
| soja      |   5 |      2 | 2010-08-13     | 2012-10-23  |       1095 |       550 |     1.581 |         1.244 |     1.27  |             51.282 |
| soja      |   5 |      3 | 2012-10-24     | 2015-11-23  |       1645 |       550 |     1.739 |         1.343 |     1.294 |             52.425 |
| soja      |   5 |      4 | 2015-11-24     | 2018-02-07  |       2195 |       550 |     1.453 |         1.395 |     1.042 |             58.288 |
| soja      |   5 |      5 | 2018-02-08     | 2020-04-24  |       2745 |       550 |     1.743 |         1.385 |     1.259 |             43.431 |
| soja      |   5 |      6 | 2020-04-27     | 2022-07-08  |       3295 |       550 |     4     |         3.983 |     1.004 |             54.182 |
| soja      |   5 |      7 | 2022-07-11     | 2024-09-18  |       3845 |       550 |     3.096 |         2.893 |     1.07  |             51.818 |
| soja      |   5 |      8 | 2024-09-19     | 2026-12-04  |       4395 |       550 |     1.921 |         1.795 |     1.07  |             56.909 |
| milho     |   1 |      1 | 2006-12-27     | 2009-05-20  |        598 |       594 |     0.146 |         0.14  |     1.045 |             57.712 |
| milho     |   1 |      2 | 2009-05-21     | 2011-10-06  |       1192 |       594 |     0.13  |         0.136 |     0.962 |             64.94  |
| milho     |   1 |      3 | 2011-10-07     | 2014-02-25  |       1786 |       594 |     0.182 |         0.189 |     0.966 |             64.41  |
| milho     |   1 |      4 | 2014-02-26     | 2017-05-31  |       2380 |       594 |     0.259 |         0.265 |     0.975 |             60.239 |
| milho     |   1 |      5 | 2017-06-01     | 2019-10-16  |       2974 |       594 |     0.272 |         0.287 |     0.949 |             63.667 |
| milho     |   1 |      6 | 2019-10-17     | 2022-03-09  |       3568 |       594 |     0.438 |         0.474 |     0.925 |             65.936 |
| milho     |   1 |      7 | 2022-03-10     | 2024-07-24  |       4162 |       594 |     0.378 |         0.383 |     0.986 |             56.734 |
| milho     |   1 |      8 | 2024-07-25     | 2026-12-10  |       4756 |       594 |     0.242 |         0.264 |     0.915 |             67.797 |
| milho     |   5 |      1 | 2006-12-20     | 2009-05-14  |        590 |       594 |     0.643 |         0.582 |     1.105 |             53.492 |
| milho     |   5 |      2 | 2009-05-15     | 2011-09-30  |       1184 |       594 |     0.377 |         0.421 |     0.897 |             67.577 |
| milho     |   5 |      3 | 2011-10-03     | 2014-02-19  |       1778 |       594 |     0.579 |         0.663 |     0.874 |             70.238 |
| milho     |   5 |      4 | 2014-02-20     | 2017-05-25  |       2372 |       594 |     0.825 |         0.925 |     0.892 |             69.44  |
| milho     |   5 |      5 | 2017-05-26     | 2019-10-10  |       2966 |       594 |     0.805 |         0.87  |     0.925 |             67.791 |
| milho     |   5 |      6 | 2019-10-11     | 2022-03-03  |       3560 |       594 |     1.509 |         1.739 |     0.867 |             68.013 |
| milho     |   5 |      7 | 2022-03-04     | 2024-07-18  |       4154 |       594 |     1.269 |         1.227 |     1.035 |             56.007 |
| milho     |   5 |      8 | 2024-07-19     | 2026-12-04  |       4748 |       594 |     0.891 |         1.028 |     0.867 |             69.477 |
