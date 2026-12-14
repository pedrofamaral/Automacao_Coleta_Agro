"""Figuras do experimento (PNG para o relatório), com a paleta de referência do painel.

Regras: um eixo por gráfico (comparações em small multiples), linhas de 2 px, grade em linha
fina, o baseline ingênuo em cinza como referência e o modelo em destaque.
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from agro_pipeline.ml.features import nome_feature as _nome_feature  # noqa: E402

AZUL, LARANJA = "#2a78d6", "#eb6834"
TINTA, SECUNDARIA, MUTED, GRADE, BASE = "#0b0b0b", "#52514e", "#898781", "#e1e0d9", "#c3c2b7"
SUPERFICIE = "#fcfcfb"

def _estilo() -> None:
    plt.rcParams.update({
        "font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 10,
        "figure.facecolor": SUPERFICIE, "axes.facecolor": SUPERFICIE, "savefig.facecolor": SUPERFICIE,
        "axes.edgecolor": BASE, "axes.labelcolor": SECUNDARIA, "axes.titlecolor": TINTA,
        "axes.spines.top": False, "axes.spines.right": False,
        "axes.grid": True, "grid.color": GRADE, "grid.linewidth": 0.8, "axes.axisbelow": True,
        "xtick.color": MUTED, "ytick.color": MUTED, "legend.frameon": False,
        "text.color": TINTA,
    })


def _horizonte(h: int) -> str:
    return f"{h} pregão à frente" if h == 1 else f"{h} pregões à frente"


def mae_relativo_por_ano(maes: dict[tuple[str, int], pd.DataFrame], destino: Path) -> None:
    """MAE de cada modelo ÷ MAE do ingênuo, por ano de teste. Abaixo de 1 = melhor que o ingênuo."""
    _estilo()
    fig, eixos = plt.subplots(2, 2, figsize=(10, 6.2), sharex=True, sharey=True)
    for ax, ((alvo, h), mae) in zip(eixos.flat, sorted(maes.items())):
        rel = mae[["xgboost", "sazonal"]].div(mae["ingenuo"], axis=0)
        ax.axhline(1, color=MUTED, linewidth=1.5)
        ax.plot(rel.index, rel["sazonal"], color=LARANJA, linewidth=2, marker="o", markersize=5, label="Sazonal")
        ax.plot(rel.index, rel["xgboost"], color=AZUL, linewidth=2, marker="o", markersize=5, label="XGBoost")
        ax.set_title(f"{alvo.capitalize()}, {_horizonte(h)}", loc="left", fontsize=11)
        ax.text(rel.index[0], 1, "ingênuo ", color=MUTED, va="top", ha="left", fontsize=9)
    for ax in eixos[:, 0]:
        ax.set_ylabel("MAE ÷ MAE do ingênuo")
    eixos[0, 0].legend(loc="upper left", ncols=2)
    fig.suptitle("Erro relativo à previsão ingênua (abaixo de 1 = melhor)", x=0.01, ha="left", fontsize=12)
    fig.tight_layout()
    fig.savefig(destino, dpi=160)
    plt.close(fig)


def previsao_recente(prevs: dict[str, pd.DataFrame], h: int, destino: Path, n: int = 120) -> None:
    """Últimos n dias de teste: preço observado, XGBoost e ingênuo, um painel por produto."""
    _estilo()
    fig, eixos = plt.subplots(len(prevs), 1, figsize=(10, 3.6 * len(prevs)))
    for ax, (alvo, prev) in zip(eixos, prevs.items()):
        p = prev.sort_values("data_alvo").tail(n)
        ax.plot(p["data_alvo"], p["preco"], color=MUTED, linewidth=1.5, label=f"Ingênuo (preço de {h} pregões antes)")
        ax.plot(p["data_alvo"], p["preco"] * np.exp(p["xgboost"]), color=AZUL, linewidth=2, label="XGBoost")
        ax.plot(p["data_alvo"], p["preco_alvo"], color=TINTA, linewidth=2, label="Preço observado")
        ax.set_ylabel("R$/saca de 60 kg")
        ax.set_title(f"{alvo.capitalize()}: previsão {_horizonte(h)}, período de teste mais recente",
                     loc="left", fontsize=11)
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%m/%Y"))
    eixos[0].legend(loc="upper left", ncols=3)
    fig.tight_layout()
    fig.savefig(destino, dpi=160)
    plt.close(fig)


def importancia(imps: dict[str, pd.Series], h: int, destino: Path, n: int = 10) -> None:
    """Participação de cada feature no ganho total do XGBoost, um painel por produto."""
    _estilo()
    fig, eixos = plt.subplots(1, len(imps), figsize=(11, 4.4), sharex=True)
    for ax, (alvo, imp) in zip(eixos, imps.items()):
        top = (100 * imp / imp.sum()).head(n)[::-1]
        ax.barh([_nome_feature(f) for f in top.index], top.values, color=AZUL, height=0.6)
        ax.grid(axis="y", visible=False)
        ax.set_xlabel("% do ganho total (média entre os anos de teste)")
        ax.set_title(f"{alvo.capitalize()}, {_horizonte(h)}", loc="left", fontsize=11)
    fig.suptitle("Features mais usadas pelo XGBoost", x=0.01, ha="left", fontsize=12)
    fig.tight_layout()
    fig.savefig(destino, dpi=160)
    plt.close(fig)


AQUA = "#00b894"


def kfold(resumo: pd.DataFrame, destino: Path) -> None:
    """Redução do erro em relação ao ingênuo, por esquema de validação (k-fold embaralhado × temporal).

    Barras divergentes a partir de zero: à direita o XGBoost erra menos que o ingênuo, à esquerda
    erra mais. Cores validadas (azul/laranja/aqua, todos os pares) e valor escrito em cada barra.
    """
    esquemas = [  # (chave no resumo, rótulo, cor), na ordem de cima para baixo dentro de cada caso
        ("embaralhado_2019", "k-fold embaralhado (mesmos dias de teste, 2019 em diante)", LARANJA),
        ("anual", "walk-forward anual (2019 em diante)", AZUL),
        ("temporal", "TimeSeriesSplit, intervalo = h (2008 em diante)", AQUA),
    ]
    casos = [("milho", 1), ("milho", 5), ("soja", 1), ("soja", 5)]
    _estilo()
    fig, ax = plt.subplots(figsize=(10, 6))
    altura, passo = 0.26, 1.0
    for i, (produto, h) in enumerate(casos):
        for j, (chave, rotulo, cor) in enumerate(esquemas):
            ganho = 100 * (1 - resumo.loc[(produto, h, chave), "mae_rel_agregado"])
            y = i * passo + (j - 1) * (altura + 0.02)
            ax.barh(y, ganho, height=altura, color=cor, label=rotulo if i == 0 else None)
            ax.text(ganho + (0.4 if ganho >= 0 else -0.4), y, f"{ganho:+.1f}%".replace(".", ",").replace("-", "\u2212"),
                    va="center", ha="left" if ganho >= 0 else "right", fontsize=9, color=SECUNDARIA)
    ax.axvline(0, color=MUTED, linewidth=1.5)
    ax.set_yticks([i * passo for i in range(len(casos))],
                  [f"{p.capitalize()}, {_horizonte(h)}" for p, h in casos])
    ax.invert_yaxis()
    ax.grid(axis="y", visible=False)
    lim = ax.get_xlim()
    ax.set_xlim(lim[0] - 3, lim[1] + 4)
    ax.set_xlabel("Redução do erro (MAE) em relação ao ingênuo, em %  —  à direita: XGBoost melhor")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.12), ncols=1, fontsize=9)
    fig.suptitle("Mesmo modelo, mesmos dados: o k-fold embaralhado promete ganho que não se confirma",
                 x=0.01, ha="left", fontsize=12)
    fig.tight_layout()
    fig.savefig(destino, dpi=160)
    plt.close(fig)
