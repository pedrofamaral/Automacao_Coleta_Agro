import streamlit as st

import dados

st.title("Pipeline automatizado de dados públicos do agronegócio")
st.caption(
    "Estágio Obrigatório (pré-TCC) · Ciência da Computação, PUC Minas Poços de Caldas · "
    "Pedro Amaral · Orientador: Prof. Leonardo Melo"
)

st.markdown(
    "Pipeline que **coleta todo dia, valida e guarda com histórico** preços agrícolas, câmbio e "
    "clima de fontes públicas, formando um dataset consistente para o **modelo de previsão de "
    "preços**, que é a próxima etapa do TCC."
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
1. **Agendamento:** todo dia às 19h (Brasília) o GitHub Actions dispara o pipeline. O computador
   do aluno pode estar desligado.
2. **Coleta:** cada fonte é buscada de forma independente e com novas tentativas automáticas, então
   a falha de uma não derruba as outras. O conteúdo recebido é guardado **bruto**, para
   rastreabilidade e reprocessamento.
3. **Validação de entrada:** valores nulos, datas futuras, preços não positivos, unidades ou praças
   divergentes e duplicatas são **rejeitados**, com o motivo registrado.
4. **Gravação idempotente:** rodar de novo não duplica nada. Se a fonte **corrige um valor
   passado**, a correção fica registrada.
5. **Checagens de qualidade:** completude pelo calendário da B3, fonte parada, saltos anômalos,
   valores congelados e variáveis climáticas fora do típico geram alertas. Os alertas não alteram
   os dados.
6. **Dataset:** uma linha por dia, uma coluna por série, pronto para o modelo.
""")

st.subheader("Fontes")
st.markdown("""
| Fonte | Séries | Histórico |
|---|---|---|
| **CEPEA/ESALQ** | Indicador da soja (Paranaguá/PR) e do milho (Campinas/SP), R$/saca 60 kg | soja desde 2006, milho desde 2004 |
| **Banco Central (PTAX)** | Dólar, compra e venda | desde 2004 |
| **NASA POWER** | Temperatura, chuva, umidade, radiação e vento em Sorriso/MT, Rio Verde/GO e Cascavel/PR | desde 2004 |
""")

st.subheader("O que a qualidade já encontrou nas fontes")
st.markdown("""
- **Soja "congelada" na fonte:** o preço em R$ ficou parado em R$ 61,17 por 82 dias úteis
  (set/2014 a jan/2015), enquanto o preço em US$ variava. Um modelo treinado sem essa checagem
  aprenderia um dado errado.
- **Vento suspeito em um ponto da NASA** (Sorriso/MT, mediana de 0,08 m/s): a variável fica fora
  das features do modelo.
- **Saltos de preço sinalizados que são eventos reais** (crise de 2008, "Joesley Day" em 2017,
  seca nos EUA em 2012). Por isso a regra alerta, mas não apaga.
""")

st.subheader("Próxima etapa")
st.markdown(
    "Experimento de validação: prever o preço da soja e do milho alguns dias à frente com "
    "**XGBoost**, comparando com a previsão ingênua (\"amanhã = hoje\") em validação temporal "
    "(walk-forward). O objetivo é mostrar que o dataset é utilizável para previsão. O modelo "
    "otimizado fica para o TCC."
)
st.caption("Navegue pelas páginas ao lado: Operação (execuções), Qualidade (checagens) e Exploração (gráficos).")
