"""Figura da arquitetura do pipeline para o relatório (gera arquitetura.png)."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

TINTA, SECUNDARIA, BASE = "#0b0b0b", "#52514e", "#c3c2b7"
FUNDO_COL, CAIXA, AZUL = "#f4f3ef", "#ffffff", "#2a78d6"

COLUNAS = [
    ("Fontes públicas", ["CEPEA/ESALQ\nplanilha histórica + agrobr", "Banco Central\ndólar PTAX", "NASA POWER\nclima (3 regiões)"]),
    ("GitHub Actions\n(todo dia, 19h)", ["Coleta com novas tentativas", "Validação de entrada", "Gravação idempotente",
                                          "Checagens de qualidade", "Retreino do modelo"]),
    ("Supabase\n(PostgreSQL)", ["Camada bruta (payload)", "Observações + revisões", "Execuções e checagens",
                                "Dataset diário (view)", "Previsões do modelo"]),
    ("Uso", ["Painel Streamlit\n(operação, qualidade,\nexploração, previsão)", "Experimento de ML\n(XGBoost, walk-forward)"]),
]


def main(destino: Path) -> None:
    plt.rcParams.update({"font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 9.5})
    fig, ax = plt.subplots(figsize=(11, 5.2))
    ax.set_xlim(0, 4)
    ax.set_ylim(0, 1)
    ax.axis("off")
    larg, x0s = 0.74, [0.09, 1.09, 2.09, 3.09]
    centros = []
    for (titulo, itens), x0 in zip(COLUNAS, x0s):
        ax.add_patch(FancyBboxPatch((x0 - 0.04, 0.02), larg + 0.08, 0.96, boxstyle="round,pad=0,rounding_size=0.03",
                                    facecolor=FUNDO_COL, edgecolor="none"))
        ax.text(x0 + larg / 2, 0.92, titulo, ha="center", va="center", fontsize=10.5, weight="bold", color=TINTA)
        n = len(itens)
        alt = min(0.13, 0.72 / n - 0.025)
        topo = 0.82
        passo = (topo - 0.06) / n
        ys = []
        for i, item in enumerate(itens):
            y = topo - (i + 0.5) * passo
            ax.add_patch(FancyBboxPatch((x0, y - alt / 2), larg, alt, boxstyle="round,pad=0,rounding_size=0.02",
                                        facecolor=CAIXA, edgecolor=BASE, linewidth=1))
            ax.text(x0 + larg / 2, y, item, ha="center", va="center", color=SECUNDARIA, fontsize=9)
            ys.append(y)
        centros.append((x0, ys))
    for (xa, ya), (xb, yb) in zip(centros, centros[1:]):
        ymeio = 0.44
        ax.add_patch(FancyArrowPatch((xa + larg + 0.06, ymeio), (xb - 0.06, ymeio), arrowstyle="-|>", mutation_scale=16,
                                     color=AZUL, linewidth=2))
    fig.tight_layout()
    fig.savefig(destino, dpi=200, facecolor="white")
    plt.close(fig)


if __name__ == "__main__":
    main(Path(__file__).with_name("arquitetura.png"))
