"""Painel interno do pipeline: operação, qualidade e exploração dos dados.

Rodar: streamlit run painel/app.py
Ferramenta de inspeção/análise exploratória (não é o dashboard de produto, fora do escopo).
"""

import os
import sys
from pathlib import Path

import streamlit as st

# No Streamlit Cloud o pacote não é instalado: importa direto de src/.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

# A conexão do painel vem dos Secrets (Streamlit Cloud ou .streamlit/secrets.toml local), com o
# usuário somente leitura; precisa estar no ambiente antes de importar o agro_pipeline.
try:
    if "DATABASE_URL" in st.secrets:
        os.environ["DATABASE_URL"] = st.secrets["DATABASE_URL"]
except Exception:
    pass  # sem secrets: usa o .env local (desenvolvimento)

import importlib  # noqa: E402

import dados  # noqa: E402
import estilo  # noqa: E402

# No Streamlit Cloud o servidor continua de pé quando chega código novo do GitHub: o app.py e as
# páginas são relidos, mas módulos já importados ficam na versão antiga em memória (uma página
# nova chamando uma função nova de dados.py dava AttributeError). Recarregar a cada execução
# custa milissegundos; o cache de dados (st.cache_data) é preservado.
importlib.reload(dados)
importlib.reload(estilo)

st.set_page_config(page_title="Pipeline Agro", page_icon="🌾", layout="wide")

paginas = st.navigation([
    st.Page("paginas/sobre.py", title="Sobre o projeto", icon="🌾", default=True),
    st.Page("paginas/operacao.py", title="Operação", icon="⚙️"),
    st.Page("paginas/qualidade.py", title="Qualidade", icon="🔎"),
    st.Page("paginas/exploracao.py", title="Exploração", icon="📈"),
    st.Page("paginas/previsao.py", title="Previsão", icon="🔮"),
])

with st.sidebar:
    st.caption("Dados: CEPEA/ESALQ (CC BY-NC 4.0), BCB PTAX, NASA POWER.")
    if st.button("Recarregar dados", width="stretch"):
        st.cache_data.clear()

paginas.run()
