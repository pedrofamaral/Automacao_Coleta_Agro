from pathlib import Path

import streamlit as st

import dados

FIGURAS = Path(__file__).resolve().parents[2] / "docs" / "experimento"

st.title("Pipeline automatizado de dados públicos do agronegócio")
st.caption(
    "Estágio Obrigatório (pré-TCC) · Ciência da Computação, PUC Minas Poços de Caldas · "
    "Pedro Amaral · Orientador: Prof. Leonardo Melo"
)

st.markdown(
    "Neste projeto eu construí um pipeline que **coleta todos os dias, valida e guarda com histórico** "
    "preços agrícolas, câmbio e clima de fontes públicas. Com isso formo um dataset consistente, que "
    "vai alimentar o **modelo de previsão de preços** do meu TCC."
)

r = dados.resumo()
fmt = lambda n: f"{int(n):,}".replace(",", ".")  # noqa: E731

c1, c2, c3, c4 = st.columns(4)
c1.metric(
    "Coletas automáticas na nuvem",
    f"{fmt(r['exec_nuvem_ok'])} de {fmt(r['exec_nuvem'])}",
    help="Execuções no GitHub Actions concluídas com sucesso / total.",
)
c2.metric("Observações no banco", fmt(r["observacoes"]))
c3.metric("Séries diárias", fmt(r["series"]), help="2 de preço, 2 de câmbio, 21 de clima (3 regiões × 7 variáveis).")
c4.metric(
    "Checagens de qualidade aprovadas",
    f"{fmt(r['checagens_ok'])} de {fmt(r['checagens'])}",
    help="Último lote, rodado automaticamente ao fim da coleta.",
)
st.caption(
    f"Histórico desde {r['desde']:%d/%m/%Y} · coleta automática diária desde "
    f"{r['nuvem_desde']:%d/%m/%Y} · último preço em {r['ultimo_preco']:%d/%m/%Y}"
)

st.subheader("Como funciona")
st.markdown("""
1. **Agendamento:** todo dia às 19h (horário de Brasília) o GitHub Actions dispara o pipeline na nuvem.
   Não dependo do meu computador estar ligado.
2. **Coleta:** busco cada fonte de forma independente, com novas tentativas automáticas, então a falha
   de uma não derruba as outras. Guardo o conteúdo recebido **bruto**, para conseguir rastrear a origem
   de cada valor e reprocessar sem consultar a fonte de novo.
3. **Validação de entrada:** rejeito valores nulos, datas futuras, preços não positivos, unidades ou
   praças divergentes e duplicatas, e registro o motivo de cada rejeição.
4. **Gravação idempotente:** rodar o pipeline de novo não duplica nada. Quando a fonte **corrige um valor
   passado**, eu registro a correção.
5. **Checagens de qualidade:** acompanho a completude pelo calendário da B3, fontes paradas, saltos
   anômalos, valores congelados e variáveis climáticas fora do típico. Essas checagens geram alertas,
   mas não alteram os dados.
6. **Dataset:** no fim tenho uma linha por dia e uma coluna por série, pronto para o modelo.
""")

st.subheader("Fontes")
st.markdown("""
| Fonte | Séries que coleto | Histórico |
|---|---|---|
| **CEPEA/ESALQ** | Indicador da soja (Paranaguá/PR) e do milho (Campinas/SP), R\\$/saca 60 kg | soja desde 2006, milho desde 2004 |
| **Banco Central (PTAX)** | Dólar, compra e venda | desde 2004 |
| **NASA POWER** | Temperatura, chuva, umidade, radiação e vento em Sorriso/MT, Rio Verde/GO e Cascavel/PR | desde 2004 |
""")

st.subheader("O que as checagens de qualidade já encontraram")
st.markdown("""
- **Soja "congelada" na fonte:** o preço em R\\$ ficou parado em R\\$ 61,17 por 82 dias úteis
  (set/2014 a jan/2015), enquanto o preço em US\\$ variava. Sem essa checagem, meu modelo aprenderia um
  dado errado. Por isso excluí esse trecho do experimento.
- **Vento suspeito em um ponto da NASA** (Sorriso/MT, mediana de 0,08 m/s): deixei essa variável fora
  do modelo.
- **Saltos de preço que são eventos reais** (crise de 2008, "Joesley Day" em 2017, seca nos EUA em
  2012): por isso a regra só alerta, sem apagar o dado.
""")

st.subheader("Primeiro teste de previsão")
st.markdown("""
Para mostrar que o dataset serve para previsão, fiz um experimento com **XGBoost** prevendo o preço
1 e 5 pregões à frente. Comparei com a previsão ingênua ("amanhã = hoje") em validação ano a ano
(2019–2026): cada ano é previsto só com dados anteriores a ele, sem o modelo enxergar o futuro.

- **Milho:** o modelo erra **6% a 8% menos** que a previsão ingênua, vence em quase todos os anos e acerta
  a direção do preço em cerca de **65%** das vezes. O preço do milho tem *momentum*, e o modelo aprendeu isso.
- **Soja:** o modelo fica praticamente empatado com a previsão ingênua. O preço da soja em Paranaguá
  acompanha Chicago e o dólar e se ajusta muito rápido. Para ir além, vou precisar de novas fontes no TCC,
  como os contratos futuros.
""")
figura = FIGURAS / "fig_mae_relativo_por_ano.png"
if figura.exists():
    st.image(str(figura), caption="Erro do modelo ÷ erro da previsão ingênua, por ano de teste (abaixo de 1 = melhor).")

st.subheader("Próximos passos")
st.markdown(
    "Agora vou finalizar os testes de robustez do pipeline (falhas e reprocessamento) e a documentação "
    "técnica. No TCC, desenvolvo o modelo de previsão completo a partir deste dataset."
)
st.caption("Navegue pelas páginas ao lado: Operação (execuções), Qualidade (checagens), Exploração (gráficos) e Previsão (o modelo, as previsões e como foi treinado).")
