# Roteiro do vídeo de apresentação (~10 min)

Atividade 3 — Relatório Preliminar + Vídeo. Estrutura: **contexto e dores de mercado primeiro**
(por que o projeto existe), depois a solução e uma demonstração curta do painel, e por fim o
andamento em relação à proposta.

**Antes de gravar**
- Abrir https://pipeline-agro-tcc.streamlit.app/ alguns minutos antes (o plano gratuito "dorme")
  e deixar o relatório (Figura 1, arquitetura) e o GitHub em abas ao lado.
- Conferir os números do dia na página inicial; os abaixo são de 26/10/2026 (30 coletas
  automáticas, todas com sucesso; ~197 mil observações).
- Ritmo: ~130 palavras por minuto. Não precisa ler palavra por palavra — use como guia.

---

## 1. Abertura — 0:00 a 0:30
**Tela:** página **Sobre o projeto** (título e os quatro números).

> Olá, eu sou o Pedro Henrique, e este é o meu projeto de estágio obrigatório, orientado pelo
> professor Leonardo Melo: um pipeline automatizado de coleta e estruturação de dados públicos do
> agronegócio brasileiro. Antes de mostrar o que eu construí, quero explicar por que esse problema
> importa.

## 2. Contexto e dores de mercado — 0:30 a 3:30
**Tela:** página **Exploração**, gráfico **Preços à vista**, com o período a partir de 2020 (a
subida até 2022 e a queda até 2024 ficam bem visíveis).

**2.1 O preço oscila muito, e isso pesa no bolso de quem produz**

> O agronegócio é um dos setores mais importantes da economia brasileira, e para quem produz a
> decisão mais difícil costuma ser **quando vender**. O preço oscila muito. Este gráfico usa os
> dados que o meu pipeline coletou: a saca de soja chegou a **207 reais em março de 2022** e caiu
> para **115 reais em fevereiro de 2024**, uma queda de 44%. O milho caiu quase 50% no mesmo
> período. Vender na hora errada pode significar perder boa parte da margem da safra.
>
> E o preço não depende só da lavoura. Ele depende do **dólar**, porque a soja é cotada lá fora;
> do **clima** nas regiões produtoras; e da logística, já que o frete pode chegar a 40% do valor
> das commodities agrícolas. Ou seja, para entender e prever o preço, é preciso juntar dados de
> várias fontes.

**2.2 Os dados existem, mas estão espalhados e sem histórico**

> Esses dados são públicos. O CEPEA, da ESALQ-USP, publica os indicadores de preço; o Banco
> Central publica o dólar; e a NASA publica dados de clima do mundo inteiro. O problema é que cada
> fonte tem um formato, uma frequência e um jeito diferente de acessar, e **nenhuma entrega um
> histórico consistente e atualizado automaticamente**.
>
> Eu senti isso na prática: a biblioteca que unifica o acesso a essas fontes só devolve os
> **últimos 15 dias** do CEPEA. Se ninguém guardar os dados todo dia, o histórico se perde. A CONAB
> não tem preço diário acessível, e a API oficial da B3 é restrita a clientes institucionais.

**2.3 Os dados vêm com defeito**

> Outra dor: dado público não é dado limpo. Quando passei a checar a qualidade, encontrei um
> período de **82 dias úteis em que o preço da soja ficou congelado** na própria planilha da fonte.
> Um modelo de previsão treinado em cima disso aprende um dado errado, e ninguém percebe.

**2.4 As soluções de mercado são fechadas**

> Por fim, existem plataformas de inteligência artificial para o agro, como SciCrop, Sapiens Agro,
> Climate FieldView e GoFlux. Mas todas são **fechadas**: têm infraestrutura de dados própria, que
> não é acessível a pesquisadores, estudantes ou pequenos produtores. No levantamento que fiz, não
> encontrei um pipeline **aberto e documentado** que colete e organize esses dados públicos
> brasileiros de forma contínua. É essa lacuna que o projeto ataca.

## 3. A solução — 3:30 a 4:45
**Tela:** **Figura 1 do relatório** (arquitetura) ou a seção **Como funciona** da página Sobre.

> A proposta é construir a **base de dados** que vem antes de qualquer modelo de previsão. O
> pipeline faz quatro coisas, todo dia, sozinho:
>
> Primeiro, **coleta** os preços da soja e do milho do CEPEA, o dólar do Banco Central e sete
> variáveis de clima da NASA em três regiões produtoras, com histórico desde 2004.
>
> Segundo, **valida** os dados antes de gravar: rejeita valores nulos, datas futuras, preços
> impossíveis e duplicatas.
>
> Terceiro, **guarda** tudo num banco PostgreSQL na nuvem, com o conteúdo original de cada coleta,
> para saber a origem de cada número. Rodar de novo não duplica nada.
>
> E quarto, **checa a qualidade** do que já foi gravado e avisa quando algo parece errado.
>
> Tudo isso roda todo dia às 19h no GitHub Actions, sem depender do meu computador.

## 4. Demonstração do painel — 4:45 a 8:15

**4.1 Operação — 4:45 a 5:30.** **Tela:** página **Operação** (gráfico de execuções por dia).

> Este é o painel de acompanhamento. Cada barra é um dia de coleta automática: são 30 execuções
> desde 27 de setembro, todas com sucesso, e mais de 197 mil observações no banco.

**4.2 Qualidade — 5:30 a 6:30.** **Tela:** página **Qualidade** → **Inspecionar uma série** com a
soja; passar o mouse na faixa amarela de 2014–2015.

> Aqui ficam as checagens de qualidade. Esta faixa amarela é o trecho em que a soja ficou
> congelada na fonte, aquele que eu comentei. Os pontos laranja são saltos de preço, e eu
> conferi que são eventos reais, como a crise de 2008. Por isso as checagens só alertam: elas não
> apagam dados.

**4.3 Previsão — 6:30 a 8:15.** **Tela:** página **Previsão**, soja e 5 pregões; depois trocar
para **milho**; rolar até **Previsões feitas a cada dia**.

> Para provar que essa base serve para previsão, fiz um experimento com o modelo XGBoost,
> comparando com a previsão mais simples possível: "amanhã igual a hoje". Para cada ano de 2019 a
> 2026, o modelo só treinou com os anos anteriores, então ele nunca viu o futuro.
>
> *(trocar para milho)* No milho, o modelo erra de 6 a 8% menos que essa referência e acerta a
> direção do preço em cerca de 64% das vezes. Na soja, ele empata. Faz sentido: a soja segue a
> bolsa de Chicago e o dólar, e para prevê-la vou precisar de novas fontes no TCC.
>
> *(Previsões feitas a cada dia)* E o modelo é retreinado todo dia. Esta tabela compara cada
> previsão com o preço que de fato aconteceu: até agora, o preço real ficou dentro da faixa
> prevista em quase todos os casos. São poucos dias ainda, mas o processo funciona de ponta a
> ponta.

## 5. Andamento e próximos passos — 8:15 a 9:30
**Tela:** **Quadro 1** do relatório (síntese das atividades).

> Em relação à proposta, das nove etapas, **seis estão concluídas**: levantamento das fontes,
> modelagem do banco, coletores, agendamento, qualidade dos dados e o experimento de validação.
> A revisão bibliográfica, os testes de robustez e a documentação estão em andamento.
>
> Houve ajustes em relação ao planejado, todos para melhor: troquei o banco local por um banco
> na nuvem, o que garantiu a coleta contínua mesmo com o computador desligado, e deixei CONAB e
> B3 para depois, porque não oferecem dado diário acessível.
>
> Até o relatório final, em 30 de novembro, vou implementar o reprocessamento dos dados a partir
> da camada bruta, aplicar a validação cruzada k-fold no formato temporal para ajustar o modelo,
> como meu orientador sugeriu, e concluir a documentação.

## 6. Encerramento — 9:30 a 10:00
**Tela:** voltar para a página **Sobre o projeto** ou mostrar o repositório no GitHub.

> Resumindo: o agro brasileiro tem dados públicos valiosos, mas espalhados, sem histórico e com
> defeitos. Este projeto transforma esses dados em uma base aberta, diária e confiável, o primeiro
> passo para modelos de previsão de preço no meu TCC. Todo o código está no GitHub. Obrigado!

---

## De onde vem cada informação (para responder perguntas)

| Afirmação | Fonte |
|---|---|
| Soja R$ 207 (03/2022) → R$ 115 (02/2024), −44%; milho −49% | Dados coletados pelo pipeline (indicadores CEPEA) |
| Frete pode chegar a 40% do valor das commodities | Business Moment (2026), referência da proposta |
| Plataformas fechadas (SciCrop, Sapiens Agro, Climate FieldView, GoFlux) | Levantamento de mercado da proposta |
| API da B3 restrita a clientes institucionais | B3 for Developers (FAQ), referência da proposta |
| CEPEA via agrobr só 15 dias; soja congelada por 82 dias | Testes e checagens do próprio projeto (relatório, seções 3 e 4) |
| Milho 6–8% melhor que o ingênuo; ~64% de acerto de direção | Relatório, Tabela 2 |
