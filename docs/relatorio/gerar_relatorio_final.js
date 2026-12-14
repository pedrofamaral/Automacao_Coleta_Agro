// Gera o Relatório Final de Estágio Obrigatório (.docx) no formato do modelo ABNT da PUC Minas.
// Uso: node gerar_relatorio_final.js <pasta com node_modules/docx> [saida.docx]
// Depois, abrir no Word e atualizar o sumário (ou usar o script do PowerShell descrito no README da pasta).
const path = require("path");
const fs = require("fs");
const modulos = process.argv[2];
const saida = process.argv[3] || path.join(__dirname, "Relatorio_Final_Estagio_Pedro_Amaral.docx");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, Header,
  AlignmentType, HeadingLevel, WidthType, ShadingType, BorderStyle, PageNumber, LevelFormat,
  PageBreak, VerticalAlign, ExternalHyperlink, TableOfContents, SectionType,
} = require(path.join(modulos, "node_modules", "docx"));

const RAIZ = path.resolve(__dirname, "..", "..");
const FONTE = "Arial";
const LARGURA = 9071; // 16 cm úteis (A4 com margens de 3 cm e 2 cm), em DXA
const PAGINA = { size: { width: 11906, height: 16838 }, margin: { top: 1701, bottom: 1134, left: 1701, right: 1134, header: 1134 } };

// ---------------------------------------------------------------- texto
// **negrito** e *itálico* (o itálico marca termos estrangeiros, como pede a ABNT).
function runs(texto, base = {}) {
  return texto.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean).map((p) => {
    if (p.startsWith("**")) return new TextRun({ text: p.slice(2, -2), bold: true, font: FONTE, ...base });
    if (p.startsWith("*") && p.length > 2) return new TextRun({ text: p.slice(1, -1), italics: true, font: FONTE, ...base });
    return new TextRun({ text: p, font: FONTE, ...base });
  });
}
const corpo = { size: 24 }; // 12 pt
const espaco = { line: 360, before: 0, after: 120 }; // espaçamento 1,5

const P = (texto, opts = {}) =>
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: espaco, children: runs(texto, corpo), ...opts });
const H1 = (texto) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(texto.toUpperCase()) });
const H2 = (texto) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(texto) });
// Título sem indicativo numérico (Referências, Apêndices): centralizado, entra no sumário.
const H1c = (texto) => new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER,
                                       children: runs(texto) });
// Título pré-textual (Resumo, Sumário): centralizado, fora do sumário.
const tituloPre = (texto) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 360 }, pageBreakBefore: true,
                                             children: [new TextRun({ text: texto, bold: true, font: FONTE, size: 24 })] });
let nLista = 0;
const novaLista = () => ++nLista;
// Alínea "a)", "b)"... — cada lista recomeça em "a)".
const alinea = (texto, lista) =>
  new Paragraph({ numbering: { reference: "alineas", level: 0, instance: lista }, alignment: AlignmentType.JUSTIFIED,
                  spacing: { line: 360, after: 80 }, children: runs(texto, corpo) });
const quebra = () => new Paragraph({ children: [new PageBreak()] });

// ---------------------------------------------------------------- ilustrações (título acima, fonte abaixo)
let nFig = 0, nTab = 0, nQuadro = 0;
const titulo = (texto) => new Paragraph({ alignment: AlignmentType.LEFT, keepNext: true, keepLines: true,
                                          spacing: { before: 240, after: 80, line: 240 },
                                          children: runs(texto, { size: 20 }) });
const fonte = (notas = [], texto = "Fonte: Elaboração própria (2026).") => [
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: { before: 80, after: notas.length ? 0 : 280, line: 240 },
                  children: runs(texto, { size: 20 }) }),
  ...notas.map((n, i) => new Paragraph({ alignment: AlignmentType.JUSTIFIED,
                                         spacing: { before: 0, after: i === notas.length - 1 ? 280 : 0, line: 240 },
                                         children: runs(n, { size: 20 }) })),
];

function dimensoesPng(arquivo) {
  const b = fs.readFileSync(arquivo);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), dados: b };
}

function figura(arquivo, tituloFig, { largura = 600, fonteTxt, notas = [] } = {}) {
  nFig += 1;
  const { w, h, dados } = dimensoesPng(path.join(RAIZ, arquivo));
  let lw = largura, lh = Math.round((h / w) * largura);
  const maxAlt = 760;
  if (lh > maxAlt) { lw = Math.round(lw * maxAlt / lh); lh = maxAlt; }
  return [
    titulo(`Figura ${nFig} – ${tituloFig}`),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 }, keepNext: true,
                    children: [new ImageRun({ type: "png", data: dados, transformation: { width: lw, height: lh },
                                              altText: { title: tituloFig, description: tituloFig, name: `figura${nFig}` } })] }),
    ...fonte(notas, fonteTxt),
  ];
}

const linha = (cor = "000000", tam = 4) => ({ style: BorderStyle.SINGLE, size: tam, color: cor });
const nada = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

function celula(texto, largura, { header = false, bordas, alinhar = AlignmentType.LEFT, tamanho = 20, sombra } = {}) {
  return new TableCell({
    width: { size: largura, type: WidthType.DXA },
    borders: bordas,
    verticalAlign: VerticalAlign.CENTER,
    shading: sombra ? { fill: sombra, type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ alignment: header ? AlignmentType.CENTER : alinhar, spacing: { line: 240 }, keepNext: true,
                               children: runs(String(texto), { size: tamanho, ...(header ? { bold: true } : {}) }) })],
  });
}

function conferir(larguras) {
  const soma = larguras.reduce((a, b) => a + b, 0);
  if (soma !== LARGURA) throw new Error(`larguras somam ${soma}, esperado ${LARGURA}`);
}

// Quadro (informação textual): bordas em todos os lados, cabeçalho sombreado, como no modelo.
function quadro(tituloQ, cabecalho, linhas, larguras, { notas = [], fonteTxt, tamanho = 20 } = {}) {
  conferir(larguras);
  nQuadro += 1;
  const b = { top: linha(), bottom: linha(), left: linha(), right: linha() };
  return [
    titulo(`Quadro ${nQuadro} – ${tituloQ}`),
    new Table({
      width: { size: LARGURA, type: WidthType.DXA }, columnWidths: larguras,
      rows: [
        new TableRow({ tableHeader: true, children: cabecalho.map((t, i) => celula(t, larguras[i], { header: true, bordas: b, sombra: "E7E6E6", tamanho })) }),
        ...linhas.map((l) => new TableRow({ cantSplit: true, children: l.map((t, i) => celula(t, larguras[i], { bordas: b, tamanho })) })),
      ],
    }),
    ...fonte(notas, fonteTxt),
  ];
}

// Tabela (dados numéricos): laterais abertas e traços só no cabeçalho e no fim, como nas normas do IBGE.
function tabela(tituloT, cabecalho, linhas, larguras, { notas = [], fonteTxt, numericas = [] } = {}) {
  conferir(larguras);
  nTab += 1;
  const n = linhas.length;
  const bCab = { top: linha("000000", 8), bottom: linha(), left: nada, right: nada };
  const bLin = (j) => ({ top: nada, bottom: j === n - 1 ? linha("000000", 8) : nada, left: nada, right: nada });
  return [
    titulo(`Tabela ${nTab} – ${tituloT}`),
    new Table({
      width: { size: LARGURA, type: WidthType.DXA }, columnWidths: larguras,
      rows: [
        new TableRow({ tableHeader: true, children: cabecalho.map((t, i) => celula(t, larguras[i], { header: true, bordas: bCab })) }),
        ...linhas.map((l, j) => new TableRow({ cantSplit: true, children: l.map((t, i) =>
          celula(t, larguras[i], { bordas: bLin(j), alinhar: numericas.includes(i) ? AlignmentType.CENTER : AlignmentType.LEFT })) })),
      ],
    }),
    ...fonte(notas, fonteTxt),
  ];
}

const link = (texto, url) =>
  new ExternalHyperlink({ link: url, children: [new TextRun({ text: texto, style: "Hyperlink", font: FONTE, ...corpo })] });

// ---------------------------------------------------------------- dados de identificação
const ALUNO = "Pedro Henrique Franco Moreira Amaral";
const TITULO = "Pipeline automatizado de coleta e estruturação de dados públicos do agronegócio brasileiro";
const AREA = "Ciência de Dados – Engenharia de Dados";
const ORIENTADOR = "Prof. Leonardo Melo";
const PERIODO = "2º semestre de 2026";

const centro = (texto, { tam = 24, bold = false, antes = 0, depois = 0 } = {}) =>
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: antes, after: depois },
                  children: [new TextRun({ text: texto, font: FONTE, size: tam, bold })] });

const capa = [
  centro("PONTIFÍCIA UNIVERSIDADE CATÓLICA DE MINAS GERAIS", { bold: true }),
  centro("Campus Poços de Caldas"),
  centro("Curso de Ciência da Computação"),
  centro(ALUNO.toUpperCase(), { antes: 2900 }),
  centro("RELATÓRIO FINAL DE ESTÁGIO OBRIGATÓRIO", { bold: true, antes: 2700, depois: 160 }),
  centro(TITULO.toUpperCase(), { bold: true, depois: 60 }),
  centro(AREA),
  centro("Poços de Caldas", { antes: 4300 }),
  centro(PERIODO),
];

const folhaRosto = [
  centro(ALUNO.toUpperCase()),
  centro(TITULO.toUpperCase(), { bold: true, antes: 2600 }),
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, indent: { left: 4536 }, spacing: { before: 1400, after: 200, line: 240 },
                  children: runs("Relatório Final apresentado à disciplina de Estágio Obrigatório Acadêmico do Curso de Ciência da Computação da Pontifícia Universidade Católica de Minas Gerais, Campus Poços de Caldas.", corpo) }),
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, indent: { left: 4536 }, spacing: { line: 240 },
                  children: runs(`Professor orientador: ${ORIENTADOR}`, corpo) }),
  centro("Poços de Caldas", { antes: 6200 }),
  centro(PERIODO),
];

// ---------------------------------------------------------------- resumo e sumário
const resumo = [
  tituloPre("RESUMO"),
  P("O agronegócio brasileiro dispõe de dados públicos relevantes para a análise de preços agrícolas, como os indicadores do Centro de Estudos Avançados em Economia Aplicada (CEPEA/ESALQ-USP), a cotação do dólar PTAX do Banco Central do Brasil e as variáveis climáticas do projeto NASA POWER. Essas informações, porém, estão dispersas, em formatos heterogêneos e, em parte, sem histórico acessível de forma automatizada. O objetivo deste estágio foi desenvolver um *pipeline* automatizado de coleta, tratamento e estruturação desses dados, que disponibilizasse um conjunto de dados diário, historicamente consistente e validado, para apoiar o desenvolvimento de modelos de previsão de preços no Trabalho de Conclusão de Curso. O *pipeline* foi implementado em Python, com coletores independentes para os indicadores da soja e do milho, o dólar PTAX e sete variáveis climáticas em três regiões produtoras; validação de entrada; gravação idempotente em banco PostgreSQL gerenciado, com preservação do conteúdo bruto de cada coleta e registro das revisões feitas pelas fontes; checagens automáticas de qualidade; e execução diária agendada no GitHub Actions. A utilidade do conjunto de dados foi verificada por um experimento com o algoritmo XGBoost, avaliado por validação *walk-forward* e comparado à previsão ingênua. Entre 27 de setembro e 6 de dezembro de 2026, o *pipeline* realizou 71 execuções automáticas, todas com as coletas concluídas, e passou a manter cerca de 198 mil observações de 25 séries, com histórico desde 2004. As checagens revelaram defeitos reais nas fontes, como 82 dias úteis de preço congelado da soja e valores de precipitação recebidos 24 vezes maiores que os corretos. No experimento, o modelo errou de 6% a 8% menos que a previsão ingênua para o milho e não superou essa referência para a soja, resultado coerente com um preço de exportação que se ajusta rapidamente a novas informações. Nas 128 previsões diárias conferidas fora da amostra, o erro do modelo ficou próximo ao da previsão ingênua, e o preço real ficou dentro da faixa de 80% em 73% dos casos. Conclui-se que o objetivo geral foi atingido: o conjunto de dados é consistente, auditável e utilizável para previsão. Ficaram como trabalhos futuros o reprocessamento a partir da camada bruta com testes de integração, a documentação de uso e a validação cruzada *k-fold* temporal para o ajuste do modelo."),
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: { before: 240, line: 360 },
                  children: [new TextRun({ text: "Palavras-chave: ", bold: true, font: FONTE, ...corpo }),
                             ...runs("engenharia de dados; *pipeline* de dados; qualidade de dados; agronegócio; previsão de preços.", corpo)] }),
];

const sumario = [
  tituloPre("SUMÁRIO"),
  new TableOfContents("Sumário", { hyperlink: true, headingStyleRange: "1-2" }),
];

// ---------------------------------------------------------------- 1 Introdução
const introducao = [
  H1("1 Introdução"),
  P("O agronegócio ocupa posição central na economia brasileira, e a formação dos preços agrícolas depende de fatores como a oferta e a demanda internacionais, a taxa de câmbio e as condições climáticas das regiões produtoras. Diversas instituições públicas disponibilizam dados sobre esses fatores, como o Centro de Estudos Avançados em Economia Aplicada (CEPEA/ESALQ-USP), o Banco Central do Brasil (BCB) e a agência espacial norte-americana (NASA). Essas informações, porém, encontram-se dispersas, em formatos heterogêneos e, em alguns casos, acessíveis apenas por consultas pontuais, sem um histórico consolidado e verificado que possa ser usado diretamente em modelos de previsão."),
  P("A previsão de preços de commodities agrícolas com aprendizado de máquina é tema de pesquisa ativo, como mostram a revisão bibliométrica de Porto (2022) e trabalhos que aplicam algoritmos de aprendizado de máquina a esses preços (LUDOVICO *et al.*, 2023), combinam séries históricas e notícias em redes LSTM (FRANÇA; LIMA, 2026) ou comparam modelos econométricos e de aprendizado de máquina na previsão do preço do milho (MAXIR; SUZUKI, 2025). Em todos eles, o resultado depende de séries históricas previamente reunidas e tratadas. No mercado, o levantamento feito na proposta (SciCrop, Sapiens Agro, Climate FieldView e GoFlux) mostrou plataformas fechadas, com infraestrutura de dados própria, e não identificou um *pipeline* aberto e documentado que colete e estruture continuamente os dados públicos brasileiros."),
  P("Durante a execução, essa dificuldade confirmou-se na prática. A biblioteca **agrobr** (AGROBR, 2026), que unifica o acesso a fontes públicas brasileiras, retorna apenas os quinze dias úteis mais recentes dos indicadores do CEPEA; o histórico depende, portanto, de um processo próprio de coleta e persistência. Além disso, as checagens implementadas revelaram defeitos nas próprias fontes, como um período de 82 dias úteis em que o preço da soja em reais permaneceu congelado e um episódio em que a precipitação chegou 24 vezes maior que o valor correto, o que reforça a necessidade de controle de qualidade antes de qualquer modelagem."),
  P("Nesse contexto, a questão que orientou o estágio foi: **é possível construir, apenas com fontes públicas e infraestrutura gratuita, um conjunto de dados diário, consistente e auditável de preços agrícolas, câmbio e clima, apto a ser usado em modelos de previsão de preços?** Para respondê-la, desenvolveu-se um *pipeline* automatizado que coleta diariamente os indicadores de preço da soja e do milho, a cotação do dólar PTAX e sete variáveis climáticas em três regiões produtoras, com histórico desde 2004; valida e armazena os dados em banco relacional na nuvem; executa checagens automáticas de qualidade; e alimenta um experimento de previsão com aprendizado de máquina, retreinado a cada dia. Por orientação do professor, ficaram fora do escopo desta etapa o modelo de previsão otimizado, o custo logístico (frete) e o preço líquido por praça, o motor de decisão de venda e o painel de visualização como produto."),
  P("Este relatório apresenta os objetivos e as alterações em relação à proposta (seção 2), as atividades desenvolvidas (seção 3), os resultados obtidos e sua validação (seção 4), as dificuldades e os ajustes realizados (seção 5) e as considerações finais (seção 6)."),
];

// ---------------------------------------------------------------- 2 Objetivos
const L_OBJ = novaLista(), L_ALT = novaLista();
const objetivos = [
  H1("2 Objetivos"),
  H2("2.1 Objetivo geral"),
  P("Desenvolver um *pipeline* automatizado de coleta, tratamento e estruturação de dados públicos de preços agrícolas e de variáveis relacionadas (câmbio e clima), disponibilizando um conjunto de dados historicamente consistente e validado para uso em análises preditivas futuras."),
  H2("2.2 Objetivos específicos"),
  alinea("mapear e avaliar as fontes públicas de dados disponíveis (CEPEA, CONAB, IBGE, B3 e NASA POWER);", L_OBJ),
  alinea("definir um modelo de dados para armazenar preços, câmbio e clima de forma normalizada e consistente;", L_OBJ),
  alinea("construir um *pipeline* ETL automatizado e agendado que colete e armazene os dados periodicamente;", L_OBJ),
  alinea("implementar checagens de qualidade de dados, como o tratamento de valores ausentes, duplicatas e inconsistências;", L_OBJ),
  alinea("validar a utilidade do conjunto de dados por meio de um experimento simples de previsão (modelo de referência), demonstrando sua aptidão para trabalhos futuros de aprendizado de máquina;", L_OBJ),
  alinea("disponibilizar o conjunto de dados estruturado, documentado e consultável, em banco de dados ou em exportação para CSV.", L_OBJ),
  H2("2.3 Alterações em relação à proposta"),
  P("O objetivo geral e os objetivos específicos foram mantidos. Os ajustes de escopo e de tecnologia a seguir, já apresentados no Relatório Preliminar, decorreram do que se verificou na execução:"),
  alinea("**fontes:** CONAB, IBGE e B3 ficaram fora da primeira versão, pois a biblioteca agrobr não oferece preço diário da CONAB, a produção agrícola do IBGE tem periodicidade anual e a API oficial da B3 é restrita a clientes institucionais; o Banco Central (PTAX) foi incorporado como fonte de câmbio;", L_ALT),
  alinea("**coleta:** em vez de raspagem de páginas, a coleta usa a biblioteca agrobr e o download direto da planilha histórica oficial do CEPEA;", L_ALT),
  alinea("**armazenamento:** o PostgreSQL com TimescaleDB em Docker local foi substituído por PostgreSQL gerenciado (Supabase), porque a virtualização do computador de desenvolvimento está indisponível e a coleta contínua exige um banco sempre acessível; o TimescaleDB mostrou-se desnecessário para cerca de 200 mil registros;", L_ALT),
  alinea("**orquestração:** em vez de cron ou Apache Airflow, o *pipeline* é agendado no GitHub Actions, que o executa na nuvem, independentemente do computador do desenvolvedor e sem servidor de orquestração próprio;", L_ALT),
  alinea("**acréscimo:** foi desenvolvido um painel web (Streamlit) como ferramenta de apoio ao acompanhamento da operação, da qualidade e do experimento; ele não constitui o painel de produto, que permanece fora do escopo.", L_ALT),
  P("Em relação ao cronograma do Relatório Preliminar, houve três alterações. Primeiro, a validação cruzada *k-fold* temporal com ajuste de hiperparâmetros, solicitada pelo orientador e prevista para novembro, não foi realizada: o estudo ficou restrito à análise conceitual descrita na seção 3.11 e passa a constar como trabalho futuro. Segundo, o comando de reprocessamento a partir da camada bruta, os testes de integração com banco e a documentação de uso (README e documento de arquitetura) não foram concluídos no prazo da disciplina; essas atividades aparecem como parciais no Quadro 1. Terceiro, o acompanhamento da operação estendeu-se até 6 de dezembro de 2026, o que permitiu conferir 128 previsões diárias com o preço que de fato ocorreu."),
];

// ---------------------------------------------------------------- 3 Atividades
const atividades = [
  H1("3 Atividades desenvolvidas"),
  P("As atividades seguiram a sequência da proposta aprovada. O Quadro 1 sintetiza a situação final de cada uma, e as subseções seguintes descrevem a finalidade de cada etapa, o que foi executado, os métodos e recursos empregados e os resultados verificáveis."),
  H2("3.1 Síntese da execução das atividades"),
  ...quadro("Síntese da execução das atividades",
    ["Atividade prevista", "Situação final", "Trabalho realizado", "Resultado / evidência"],
    [
      ["1. Revisão bibliográfica", "Parcial", "Trabalhos sobre previsão de preços agrícolas com aprendizado de máquina e sobre avaliação de previsões em séries temporais", "Fundamentação do experimento (seção 3.2); revisão sobre arquiteturas de *pipelines* não aprofundada"],
      ["2. Levantamento das fontes", "Concluída", "Consultas reais a CEPEA, CONAB, IBGE, B3, BCB e NASA POWER", "Três fontes adotadas, com histórico desde 2004 (seção 3.3)"],
      ["3. Modelagem do banco de dados", "Concluída", "Modelo com catálogo de séries, camada bruta, revisões e auditoria", "11 tabelas e 2 visões (Figura 1 e Apêndice A)"],
      ["4. Implementação dos coletores", "Concluída", "Seis coletores independentes, validação de entrada e gravação idempotente", "198.025 observações; reexecuções sem duplicidade"],
      ["5. Orquestração e agendamento", "Concluída", "Execução diária no GitHub Actions, com alerta por e-mail", "71 execuções de 27/09 a 06/12/2026, todas com coleta concluída"],
      ["6. Validação e qualidade dos dados", "Concluída", "Validação de entrada e cinco regras automáticas de qualidade", "78 checagens por execução; defeitos reais detectados nas fontes"],
      ["7. Experimento de validação (aprendizado de máquina)", "Concluída", "XGBoost comparado às previsões ingênua e sazonal, com validação *walk-forward* e retreino diário", "Milho: erro 6% a 8% menor que o ingênuo; 128 previsões diárias conferidas"],
      ["8. Testes de robustez", "Parcial", "30 testes automatizados e 70 dias de operação contínua", "Reprocessamento e testes de integração com banco não implementados"],
      ["9. Documentação", "Parcial", "Registro de decisões, relatório automático do experimento, painel e este relatório", "README e documento de arquitetura não redigidos"],
      ["Validação cruzada *k-fold* (solicitada pelo orientador)", "Não realizada", "Análise conceitual e plano de implementação", "Indicada como trabalho futuro (seção 3.11)"],
      ["Painel de acompanhamento (complementar)", "Concluída", "Painel web com cinco páginas e acesso somente leitura", "Publicado na nuvem (Figuras 2 e 3)"],
    ],
    [2150, 1250, 2971, 2700]),

  H2("3.2 Revisão bibliográfica"),
  P("A finalidade desta etapa foi fundamentar as escolhas do *pipeline* e do experimento. Na fase de proposta, foram levantados trabalhos sobre previsão de preços de commodities agrícolas com aprendizado de máquina (PORTO, 2022; LUDOVICO *et al.*, 2023; MAXIR; SUZUKI, 2025; FRANÇA; LIMA, 2026) e soluções de mercado do setor. Durante a execução, a revisão concentrou-se na avaliação de previsões em séries temporais, que orientou três decisões do experimento. A primeira é que toda previsão deve ser comparada com referências simples, como a previsão ingênua, que repete o último valor observado e costuma ser difícil de superar em séries de preços (HYNDMAN; ATHANASOPOULOS, 2021). A segunda é que a avaliação deve respeitar a ordem do tempo, treinando o modelo apenas com o passado e testando-o em origens sucessivas, procedimento conhecido como avaliação com origem móvel ou *walk-forward* (TASHMAN, 2000). A terceira é que a validação cruzada *k-fold* tradicional, que embaralha as observações, exige cuidados em séries temporais, pois pode treinar o modelo com informação posterior ao período avaliado (BERGMEIR; BENÍTEZ, 2012; CHUGANI, 2024)."),
  P("O XGBoost, algoritmo de *gradient boosting* com árvores de decisão (CHEN; GUESTRIN, 2016), foi adotado como modelo do experimento por lidar bem com variáveis heterogêneas sem exigir padronização. Para interpretar a diferença de previsibilidade entre os mercados, recorreu-se à hipótese de mercados eficientes, segundo a qual preços amplamente negociados incorporam rapidamente a informação disponível (FAMA, 1970). As buscas usaram o Google Acadêmico, a SciELO, o Portal de Periódicos CAPES e a documentação técnica das ferramentas. A atividade é considerada parcial porque a revisão sobre arquiteturas de *pipelines* de dados, prevista no Relatório Preliminar, não foi aprofundada."),

  H2("3.3 Levantamento e avaliação das fontes"),
  P("O objetivo foi avaliar as fontes previstas quanto a formato, frequência, profundidade do histórico e confiabilidade. Após a configuração do ambiente (Python 3.13, Git e GitHub), cada fonte foi consultada de fato por meio da biblioteca agrobr, e a profundidade do histórico disponível foi investigada uma a uma."),
  P("Constatou-se que a agrobr retorna apenas 15 dias úteis do CEPEA. Identificou-se então a planilha histórica oficial do CEPEA, que fornece a série completa: soja desde 13/03/2006 e milho desde 02/08/2004 (CEPEA, 2026a; 2026b), com valores idênticos aos da agrobr nos dias coincidentes. A PTAX está disponível desde 2004 (BANCO CENTRAL DO BRASIL, 2026), e a NASA POWER, desde 1981 (NASA, 2026), utilizada a partir de 2004 para coincidir com as demais séries. Quanto às demais fontes, a agrobr não oferece preço diário da CONAB, apenas estimativas mensais de safra (CONAB, 2026); a produção agrícola do IBGE tem periodicidade anual; e a API oficial da B3 é restrita a clientes institucionais (B3, 2026). Essas fontes ficaram para etapas posteriores."),

  H2("3.4 Modelagem do banco de dados"),
  P("A finalidade foi definir um esquema que armazenasse as séries com histórico, permitisse rastrear a origem de cada valor e acomodasse novas fontes sem retrabalho. Adotou-se um modelo \"longo\": uma tabela de catálogo de séries e uma de observações (série, data e valor), de modo que preço, câmbio e clima compartilham a mesma estrutura e as mesmas regras de qualidade. O catálogo é definido em código e sincronizado no banco a cada execução; cada série carrega os parâmetros que as regras de validação e de qualidade utilizam, como o calendário esperado e os limites físicos."),
  P("Foram criadas ainda tabelas de operação (execução e coleta, esta com o conteúdo bruto recebido de cada fonte), de revisões (valores alterados retroativamente pelas fontes), de checagens de qualidade e de resultados do experimento. O conjunto de dados para modelagem é uma visão com uma linha por dia e uma coluna por série, gerada automaticamente a partir do catálogo. No Supabase (SUPABASE, 2026), que usa o PostgreSQL 17 (THE POSTGRESQL GLOBAL DEVELOPMENT GROUP, 2026), a segurança em nível de linha bloqueia o acesso anônimo da API pública, e um usuário somente leitura atende o painel. O esquema é idempotente, isto é, pode ser reaplicado sem efeitos colaterais, e contém 11 tabelas e 2 visões, descritas no Apêndice A. A Figura 1 apresenta a arquitetura resultante."),
  ...figura("docs/relatorio/arquitetura.png", "Arquitetura do *pipeline* de dados"),

  H2("3.5 Implementação dos coletores"),
  P("O objetivo foi buscar os dados de cada fonte de forma independente, validá-los e gravá-los sem duplicidade. Foram implementadas seis tarefas de coleta: soja e milho (CEPEA), dólar PTAX (BCB) e clima em Sorriso/MT, Rio Verde/GO e Cascavel/PR (NASA POWER). O coletor do CEPEA é híbrido: usa a planilha oficial para o histórico e a agrobr para a coleta diária, com retorno automático à planilha em caso de falha. Cada busca tem até três tentativas, com espera crescente entre elas, e a falha de uma fonte não interrompe as demais."),
  P("Antes da gravação, uma validação de entrada rejeita valores nulos, datas futuras, valores fora dos limites físicos, unidades ou praças divergentes e duplicatas, registrando o motivo de cada rejeição. A gravação é idempotente: insere apenas o que é novo e registra como revisão o valor que a fonte tenha alterado, preservando o valor anterior. A cada execução, o coletor reconsulta uma janela de sobreposição (10 dias para preços e câmbio e 30 dias para o clima), o que permite recuperar dados publicados com atraso. Foram usados Python, agrobr, pandas, xlrd (leitura da planilha do CEPEA) e carga em lote no PostgreSQL."),
  P("A carga histórica inseriu 196.412 observações em 2 min 54 s. Uma segunda execução, logo em seguida, inseriu 0 e revisou 0 registros, o que comprovou a idempotência. Os valores do CEPEA obtidos pela agrobr coincidiram com os da planilha oficial."),

  H2("3.6 Orquestração e agendamento"),
  P("O objetivo foi garantir a coleta diária sem intervenção manual. Configurou-se um fluxo no GitHub Actions (GITHUB, 2026) que, todos os dias às 19h (horário de Brasília), sincroniza o esquema, executa a coleta incremental, roda as checagens de qualidade e retreina o modelo do experimento. A credencial do banco é armazenada como segredo do repositório, e cada execução publica uma tabela-resumo. Se uma coleta falhar ou uma checagem de severidade \"erro\" for reprovada, o fluxo termina com falha e o GitHub envia alerta por e-mail. Um segundo fluxo executa os testes automatizados a cada envio de código ao repositório."),
  P("Entre 27/09 e 06/12/2026, ocorreu uma execução para cada um dos 70 dias agendados, além de um teste manual, totalizando 71 execuções, todas com as coletas concluídas. Os indicadores de operação são apresentados na seção 4."),

  H2("3.7 Validação e qualidade dos dados"),
  P("A finalidade foi impedir a entrada de dados inválidos e detectar automaticamente problemas nos dados já armazenados. A validação de entrada, descrita na seção 3.5, rejeita os dados inválidos antes da gravação. Sobre os dados armazenados, que não são alterados, foram implementadas cinco regras de qualidade, parametrizadas pelo catálogo de séries: completude (dias faltantes segundo o calendário de pregões da B3), defasagem (fonte sem dado novo além do tolerado), saltos (variação diária anômala, medida por *z-score* robusto), valores repetidos (dado congelado) e faixa típica (variáveis climáticas fora do esperado). As regras e seus parâmetros estão no Apêndice B."),
  P("As regras foram calibradas com os dados reais. O calendário da B3 foi complementado com os dias em que o CEPEA não publica (24/12 e 31/12), e a regra de saltos recebeu um piso de volatilidade, sem o qual gerava 160 alarmes falsos na soja; com o piso, restaram 9, todos correspondentes a eventos reais de mercado. Foram usados pandas, numpy e a biblioteca holidays. Cada execução gera 78 checagens; no último lote, de 06/12/2026, 74 foram aprovadas, com 4 avisos e nenhum erro (Figura 2)."),
  ...figura("docs/relatorio/prints/03_qualidade_checagens.png", "Painel: resultado das checagens de qualidade de um lote", { largura: 560, fonteTxt: "Fonte: Elaboração própria (2026), captura do painel em 24/10/2026." }),

  H2("3.8 Experimento de validação com aprendizado de máquina"),
  P("O objetivo foi verificar se o conjunto de dados permite treinar e avaliar modelos de previsão de preços. O experimento prevê o preço da soja e do milho 1 e 5 pregões à frente. O modelo prevê a variação logarítmica do preço, depois convertida em reais, porque árvores de decisão não extrapolam além dos valores vistos no treino. As variáveis do dia *t* usam apenas informação disponível até *t*: retornos recentes do próprio preço, do outro grão e do dólar, distância às médias móveis, volatilidade, mês do ano e clima acumulado, este com 5 dias de atraso, que é a disponibilidade real da NASA. O trecho em que a soja ficou congelada na fonte foi excluído, e a velocidade do vento, suspeita em Sorriso/MT, não foi usada."),
  P("A avaliação usa validação *walk-forward*: para cada ano de 2019 a 2026, o modelo é treinado apenas com observações cujo preço-alvo é anterior a 1º de janeiro daquele ano e testado no próprio ano. O XGBoost é comparado com a previsão ingênua (\"amanhã igual a hoje\") e com uma previsão sazonal (variação do mesmo período do ano anterior). Os parâmetros foram fixados antes do experimento, sem otimização: 400 árvores, profundidade máxima 3, taxa de aprendizado 0,03 e amostragem de 80% das linhas e das variáveis. Testes automatizados verificam a ausência de vazamento temporal: alterar o futuro não muda as variáveis do passado, o clima recente não entra antes de estar disponível e o treino termina antes do período de teste."),
  P("Desde 14/10/2026, o modelo é retreinado diariamente após a coleta, com todo o histórico disponível, e gera uma previsão para cada produto e horizonte, com faixa de incerteza de 80% obtida dos quantis de 10% e 90% dos erros do próprio modelo nos dois últimos anos de teste. As previsões ficam gravadas no banco e são conferidas com o preço que de fato ocorre, o que constitui uma avaliação fora da amostra. Foram usados XGBoost, pandas e matplotlib; os resultados estão na seção 4.1."),

  H2("3.9 Testes de robustez"),
  P("A finalidade foi verificar o comportamento do *pipeline* frente a falhas, reprocessamento e execução contínua. Foram implementados 30 testes automatizados com pytest, executados a cada envio de código ao repositório, que cobrem: a leitura da planilha real do CEPEA, as novas tentativas com limite, o retorno à planilha quando a agrobr falha e a janela de reconsulta (8 testes); as regras de validação (3); as regras de qualidade e o calendário de pregões (7); o catálogo e o esquema, incluindo uma regressão encontrada durante o desenvolvimento (6); e a ausência de vazamento temporal no experimento (6). Todos os testes são aprovados."),
  P("A execução contínua foi verificada em operação real, com 70 dias consecutivos sem perda de coleta. A idempotência foi verificada diariamente: como cada execução reconsulta de 10 a 30 dias já gravados, qualquer duplicidade apareceria imediatamente, e as únicas alterações registradas foram revisões efetivamente feitas pelas fontes. A atividade é considerada parcial porque o comando de reprocessamento a partir da camada bruta e os testes de integração com banco (falha de rede simulada, revisão e reprocessamento, em ambiente isolado do banco de produção) não foram implementados. O isolamento de falhas entre fontes está implementado, mas não chegou a ser exercitado em produção, pois nenhuma coleta falhou no período."),

  H2("3.10 Documentação"),
  P("O objetivo foi documentar o *pipeline* e o conjunto de dados e disponibilizá-los de forma consultável. Manteve-se, ao longo do desenvolvimento, um registro datado das decisões técnicas, com as alternativas consideradas e as justificativas, que serviu de base para este relatório. O experimento gera automaticamente um relatório de resultados com tabelas e figuras, e o painel apresenta, em sua página inicial, uma descrição do projeto, das fontes e dos achados. O código está versionado em repositório público, e o conjunto de dados está disponível no banco, consultável por SQL, e pode ser exportado em CSV pelo painel. Os Apêndices A a C documentam a estrutura do banco, o catálogo de séries, as regras de qualidade e os comandos do *pipeline*. A atividade é considerada parcial porque o README (instalação, uso e licenças das fontes) e o documento de arquitetura com a explicação de cada módulo não foram redigidos."),

  H2("3.11 Validação cruzada *k-fold*"),
  P("Após o Relatório Preliminar, o orientador solicitou o estudo da validação cruzada *k-fold* para aprimorar o treinamento do modelo, tendo como referência o guia de Chugani (2024). Optou-se por não implementá-la nesta etapa e por registrá-la como próximo passo, de modo que a atividade não foi realizada. Foi feita apenas uma análise conceitual, que resultou no plano de implementação a seguir."),
  P("O *k-fold* tradicional divide os dados em *k* partes embaralhadas e supõe observações independentes, o que não vale para séries temporais: o modelo seria treinado com informação do futuro, e o erro estimado ficaria artificialmente baixo (BERGMEIR; BENÍTEZ, 2012). A variante adequada é a divisão temporal (*Time Series Split*), em que cada partição de teste é precedida apenas por dados de treino anteriores. A validação *walk-forward* do experimento já corresponde a esse esquema, com *k* = 8 partições anuais e janela de treino crescente. O plano para o TCC é formalizar essa validação, com intervalo entre treino e teste igual ao horizonte de previsão, e reportar a média e o desvio padrão do erro entre as partições; comparar, nos mesmos dados, o *k-fold* embaralhado com o temporal, para evidenciar o vazamento; e ajustar os hiperparâmetros por busca em grade com validação temporal apenas no período de treino, reservando 2019 a 2026 para a avaliação final (validação aninhada)."),

  H2("3.12 Painel de acompanhamento (atividade complementar)"),
  P("A finalidade foi permitir acompanhar a operação, a qualidade e o experimento sem consultas manuais ao banco. Desenvolveu-se um painel web com cinco páginas: visão geral do projeto; operação (execuções e coletas); qualidade (checagens e inspeção de séries, com destaque visual dos problemas); exploração (preços, câmbio, sazonalidade e correlações, com exportação do conjunto de dados em CSV); e previsão (previsão atual com faixa de incerteza, comparação entre previsto e real, desempenho por ano e descrição do modelo, Figura 3). O painel foi publicado no Streamlit Community Cloud (STREAMLIT, 2026), com acesso restrito a convidados, e conecta-se ao banco com um usuário somente leitura, cujas permissões foram verificadas: consultas são aceitas, e inserções, exclusões e alterações de estrutura são bloqueadas."),
  ...figura("docs/relatorio/prints/07_previsao_atual.png", "Painel: previsão da soja com faixa de 80% e comparação entre previsto e real", { largura: 560, fonteTxt: "Fonte: Elaboração própria (2026), captura do painel em 24/10/2026." }),
];

// ---------------------------------------------------------------- 4 Resultados
const L_ACH = novaLista();
const resultados = [
  H1("4 Resultados obtidos"),
  P("O principal resultado é um **conjunto de dados diário, consistente e auditável**, mantido automaticamente desde 27/09/2026, com 25 séries e histórico desde 2004 (Tabela 1). Cada valor armazenado pode ser rastreado até o conteúdo bruto recebido da fonte, as alterações feitas pelas fontes ficam registradas com o valor anterior, e reexecuções do *pipeline* não produzem duplicidades. O banco ocupa 41 MB, dentro do limite de 500 MB do plano gratuito."),
  ...tabela("Séries armazenadas no banco de dados (posição de 06/12/2026)",
    ["Série", "Fonte", "Início", "Último dado", "Observações"],
    [
      ["Soja – Paranaguá/PR (R$/saca de 60 kg)", "CEPEA/ESALQ", "13/03/2006", "04/12/2026", "5.169"],
      ["Milho – Campinas/SP (R$/saca de 60 kg)", "CEPEA/ESALQ", "02/08/2004", "04/12/2026", "5.565"],
      ["Dólar PTAX (venda e compra)", "BCB", "02/01/2004", "04/12/2026", "11.512"],
      ["Clima: 7 variáveis em 3 regiões", "NASA POWER", "01/01/2004", "01/12/2026", "175.779"],
      ["Total: 25 séries", "3 fontes", "—", "—", "198.025"],
    ],
    [3271, 1500, 1350, 1450, 1500],
    { numericas: [2, 3, 4], notas: ["Nota: cada série de câmbio tem 5.756 observações, e cada série climática, de 8.367 a 8.371; a radiação solar tem dados até 29/11/2026, por atraso de publicação da NASA."] }),
  P("Na **operação**, o *pipeline* funcionou sem intervenção manual durante os 70 dias acompanhados (Tabela 2 e Figura 4). Todas as 426 coletas foram concluídas na primeira tentativa. Em 8 execuções, a checagem de defasagem identificou atraso de publicação da NASA superior ao tolerado (7 dias), principalmente na radiação solar, e o fluxo terminou com alerta, como projetado; nesses casos, todas as coletas foram concluídas, e o alerta refletia o atraso da própria fonte. O agendador do GitHub Actions iniciou as execuções com atraso mediano de 3,6 horas em relação ao horário agendado, chegando a 23,4 horas no início de dezembro, comportamento previsto na documentação da plataforma para períodos de alta demanda (GITHUB, 2026). Como cada execução reconsulta os dias anteriores, os atrasos não causaram perda de dados."),
  ...tabela("Indicadores de operação do *pipeline* (27/09 a 06/12/2026)",
    ["Indicador", "Valor"],
    [
      ["Execuções na nuvem (70 agendadas e 1 manual)", "71"],
      ["Execuções com todas as coletas concluídas", "71 (100%)"],
      ["Coletas realizadas / com falha / com nova tentativa", "426 / 0 / 0"],
      ["Execuções encerradas com alerta de defasagem da NASA", "8 (11,3%)"],
      ["Duração por execução: média (mínimo–máximo)", "12,4 s (4,4–25,0 s)"],
      ["Atraso do início em relação ao horário agendado: mediana (máximo)", "3,6 h (23,4 h)"],
      ["Observações novas inseridas", "1.613"],
      ["Valores revisados retroativamente pelas fontes", "696 (todos da NASA)"],
      ["Registros rejeitados na validação de entrada", "5.721"],
      ["Retreinos do modelo de previsão (desde 14/10/2026)", "53"],
    ],
    [6571, 2500],
    { numericas: [1], notas: ["Nota: das rejeições, 5.697 são valores nulos (dias ainda não publicados pela NASA, reconsultados até serem preenchidos) e 24 estão acima do limite físico de precipitação. A execução manual foi um teste em 27/09/2026."] }),
  ...figura("docs/relatorio/figuras_final/fig_operacao.png", "Duração das execuções diárias e atraso do agendador (27/09 a 05/12/2026)", { largura: 600, notas: ["Nota: cada barra corresponde a um dia agendado; em âmbar, as execuções encerradas com alerta de defasagem da NASA."] }),
  P("Na **qualidade**, as checagens e o registro de revisões revelaram problemas que passariam despercebidos em uma coleta simples:"),
  alinea("o preço da soja em reais permaneceu congelado em R$ 61,17 por 82 dias úteis, entre 29/09/2014 e 26/01/2015, enquanto o preço em dólares da mesma planilha variava (Figura 5); no total, 11,1% dos dias da soja não têm variação, contra 1,8% no milho e 0,5% na PTAX;", L_ACH),
  alinea("a velocidade do vento da NASA em Sorriso/MT tem mediana anual de 0,11 m/s, valor fisicamente improvável e muito inferior ao das demais regiões, idêntico na API original da NASA e, portanto, característica da fonte;", L_ACH),
  alinea("entre 20 e 26/10/2026, a precipitação chegou ao *pipeline* 24 vezes maior que o valor correto (por exemplo, 18,37 mm tornou-se 440,88 mm em Cascavel/PR); a validação rejeitou os valores acima de 500 mm/dia, os demais foram gravados como revisões e, quando a fonte corrigiu os dados, o *pipeline* registrou a correção; 11 valores de 11 a 18/09/2026, já fora da janela de reconsulta, permanecem inflados (seção 5);", L_ACH),
  alinea("a NASA reprocessou, de uma vez, semanas inteiras de dados recentes em 20/10 e em 26/11/2026, com diferenças médias próximas de 1 °C nas temperaturas, compatíveis com a substituição de estimativas de tempo quase real por dados consolidados; não houve nenhuma revisão nos preços do CEPEA nem na PTAX;", L_ACH),
  alinea("a radiação solar da NASA não foi publicada em 07/09 e em 05/11/2026 nas três regiões, e os saltos de preço sinalizados correspondem a eventos reais de mercado (crise de 2008, seca nos Estados Unidos em 2012 e maio de 2017), o que confirmou a decisão de que as checagens apenas alertam, sem apagar dados.", L_ACH),
  ...figura("docs/relatorio/prints/04_qualidade_inspetor_soja.png", "Painel: série da soja com os trechos de valor repetido (em amarelo), os saltos e os dias faltantes destacados", { largura: 600, fonteTxt: "Fonte: Elaboração própria (2026), captura do painel em 24/10/2026." }),
  P("No **experimento de validação**, o XGBoost errou de 6% a 8% menos que a previsão ingênua para o milho e não superou essa referência para a soja. As previsões diárias, conferidas fora da amostra, confirmaram que o processo de previsão funciona de ponta a ponta e indicaram limitações da faixa de incerteza em períodos de tendência forte. Esses resultados e as evidências que os sustentam são detalhados a seguir."),

  H2("4.1 Evidências e validação dos resultados"),
  P("A correção do *pipeline* foi sustentada por quatro tipos de evidência: os 30 testes automatizados descritos na seção 3.9; a idempotência, comprovada na carga histórica e verificada diariamente pela reconsulta de dias já gravados; a conciliação entre fontes, pois os preços do CEPEA vieram de um espelho público até o início de novembro e do site do CEPEA a partir de então, sem nenhuma revisão: nos dias coincidentes, os valores do espelho, do site e da planilha oficial foram idênticos; e o registro de proveniência de cada coleta, que permitiu identificar essa troca de origem. Cabe uma precisão em relação ao Relatório Preliminar, que contabilizou o *status* da coleta registrado no banco: duas das execuções então descritas como bem-sucedidas (18 e 19/10/2026) tiveram as coletas concluídas, mas terminaram com o alerta de defasagem descrito na seção 4."),
  P("O experimento *walk-forward* (Tabela 3 e Figura 6) usou cerca de 1.975 dias de teste por caso, de 2019 a 2026. Para o **milho**, o XGBoost venceu a previsão ingênua em todos os oito anos no horizonte de um pregão e acertou a direção da variação em cerca de 64% dos dias. Para a **soja**, o erro ficou de 1% a 5% acima do ingênuo. A previsão sazonal foi de 43% a 50% pior que a ingênua em todos os casos, ou seja, a sazonalidade média não ajuda a prever o curto prazo."),
  ...tabela("Desempenho no teste *walk-forward* de 2019 a 2026",
    ["Produto e horizonte", "MAE do XGBoost (R$)", "MAE do ingênuo (R$)", "XGBoost ÷ ingênuo", "Anos em que venceu", "Acerto de direção"],
    [
      ["Soja, 1 pregão", "1,048", "1,034", "1,014", "2 de 8", "52,8%"],
      ["Soja, 5 pregões", "2,763", "2,635", "1,049", "1 de 8", "52,8%"],
      ["Milho, 1 pregão", "0,342", "0,364", "0,940", "8 de 8", "63,6%"],
      ["Milho, 5 pregões", "1,173", "1,280", "0,917", "5 de 8", "65,2%"],
    ],
    [1771, 1400, 1400, 1500, 1500, 1500],
    { numericas: [1, 2, 3, 4, 5], notas: ["Nota: execução do experimento de 06/12/2026, com dados até 04/12/2026. MAE = erro absoluto médio, em R$ por saca. Valores menores que 1 na coluna \"XGBoost ÷ ingênuo\" indicam vantagem do modelo."] }),
  ...figura("docs/relatorio/figuras_final/fig_mae_relativo_por_ano.png", "Erro do XGBoost e da previsão sazonal em relação à previsão ingênua, por ano de teste", { largura: 600, notas: ["Nota: abaixo de 1, o modelo errou menos que a previsão ingênua naquele ano."] }),
  P("A diferença entre os produtos tem explicação econômica. O milho de Campinas, mercado mais doméstico, apresenta inércia nas variações diárias (autocorrelação de +0,34 entre retornos consecutivos), e o modelo apoia-se sobretudo nos retornos recentes do próprio preço. Já a soja de Paranaguá, preço de exportação formado pela bolsa de Chicago e pelo câmbio, comporta-se quase como um passeio aleatório (autocorrelação de +0,11), como prevê a hipótese de mercados eficientes (FAMA, 1970). Nesse caso, o modelo distribui a importância entre clima e sazonalidade sem ganho fora da amostra, sinal de que aprendeu ruído; superar a previsão ingênua na soja exigirá informações que o conjunto de dados ainda não possui, como contratos futuros e prêmios de exportação."),
  P("As **previsões diárias**, feitas a cada dia desde 14/10/2026 e conferidas com o preço que de fato ocorreu, constituem a avaliação mais rigorosa, pois nenhuma informação do período previsto estava disponível no momento da previsão (Tabela 4 e Figura 7). Até 04/12/2026, 128 previsões puderam ser conferidas. No horizonte de um pregão, o erro do XGBoost ficou praticamente igual ao da previsão ingênua nos dois produtos, e o modelo acertou a direção do milho em 74% dos casos. O preço real ficou dentro da faixa de 80% em 73% das previsões, abaixo do nível nominal. A maior discrepância ocorreu na soja em cinco pregões, com apenas 40% de cobertura: entre outubro e novembro, a soja subiu de cerca de R$ 152 para R$ 171 por saca, e o modelo, com previsões próximas do preço corrente, ficou abaixo do preço realizado durante quase toda a alta."),
  ...tabela("Previsões diárias conferidas com o preço real (previsões de 14/10 a 03/12/2026)",
    ["Produto e horizonte", "Previsões conferidas", "Real dentro da faixa de 80%", "MAE do XGBoost (R$)", "MAE do ingênuo (R$)", "Acerto de direção"],
    [
      ["Soja, 1 pregão", "34", "26 (76%)", "0,96", "0,98", "56%"],
      ["Soja, 5 pregões", "30", "12 (40%)", "4,38", "3,61", "30%"],
      ["Milho, 1 pregão", "34", "30 (88%)", "0,22", "0,22", "74%"],
      ["Milho, 5 pregões", "30", "25 (83%)", "0,81", "0,75", "73%"],
      ["Total", "128", "93 (73%)", "—", "—", "—"],
    ],
    [1771, 1400, 1600, 1400, 1400, 1500],
    { numericas: [1, 2, 3, 4, 5], notas: ["Nota: conferência com os preços publicados até 04/12/2026; as previsões de cinco pregões feitas após 27/11/2026 ainda não tinham preço realizado."] }),
  ...figura("docs/relatorio/figuras_final/fig_previsoes_conferidas.png", "Previsões diárias do XGBoost, com faixa de 80%, e preço que de fato ocorreu", { largura: 600 }),
  P("Essas evidências têm limitações que devem ser consideradas. O período de previsões diárias é curto (sete semanas) e cobre um único regime de mercado, de alta da soja; além disso, as previsões de cinco pregões se sobrepõem, de modo que 30 previsões equivalem a apenas cerca de seis períodos independentes. Os números ainda não permitem conclusões estatísticas e mostram que a faixa de incerteza, estimada com os erros dos dois últimos anos, subestima a variação em períodos de tendência forte. Por fim, as previsões recentes usaram as variáveis de chuva acumulada afetadas pelos valores inflados de precipitação, cujo efeito não foi isolado."),

  H2("4.2 Atendimento aos objetivos"),
  P("O Quadro 2 avalia o atendimento ao objetivo geral e aos objetivos específicos apresentados na seção 2."),
  ...quadro("Avaliação do atendimento aos objetivos",
    ["Objetivo", "Situação", "Evidência / justificativa"],
    [
      ["Geral: *pipeline* automatizado e conjunto de dados consistente e validado", "Atingido", "Operação diária desde 27/09/2026; 198.025 observações validadas, rastreáveis e sem duplicidade (Tabelas 1 e 2)"],
      ["a) Mapear e avaliar as fontes públicas", "Atingido", "Seis fontes avaliadas com consultas reais; três adotadas (seção 3.3)"],
      ["b) Definir o modelo de dados", "Atingido", "Esquema com catálogo de séries, camada bruta e revisões (seção 3.4 e Apêndice A)"],
      ["c) Construir o *pipeline* ETL automatizado e agendado", "Atingido", "71 execuções automáticas, 100% com coleta concluída (Tabela 2)"],
      ["d) Implementar checagens de qualidade", "Atingido", "Validação de entrada e cinco regras; defeitos reais detectados. Limitação: valores implausíveis abaixo do limite físico não são sinalizados (seção 5)"],
      ["e) Validar o conjunto de dados com um experimento de referência", "Atingido", "Validação *walk-forward* sem vazamento; ganho consistente no milho; previsões diárias conferidas (seção 4.1)"],
      ["f) Disponibilizar o conjunto de dados estruturado, documentado e consultável", "Parcial", "Consultável por SQL e exportável em CSV pelo painel; README e documento de arquitetura não redigidos"],
    ],
    [3071, 1300, 4700]),
];

// ---------------------------------------------------------------- 5 Dificuldades
const dificuldades = [
  H1("5 Dificuldades e ajustes realizados"),
  P("**Histórico indisponível na biblioteca de coleta.** A agrobr retorna apenas 15 dias úteis do CEPEA. Localizou-se a planilha histórica oficial, que passou a ser baixada automaticamente, e adotou-se um coletor híbrido. A lição é que uma biblioteca de acesso não substitui a persistência própria dos dados."),
  P("**Arquivo da fonte com estrutura corrompida.** A planilha do CEPEA possui cabeçalho de arquivo inválido, o que impede a leitura convencional. A leitura passou a usar uma opção tolerante a esse defeito, coberta por teste com o arquivo real."),
  P("**Bloqueio de acesso a partir da nuvem.** Até o início de novembro, o site do CEPEA bloqueou os servidores do GitHub Actions, e a agrobr recorreu a um espelho público dos indicadores; a partir da semana de 09/11/2026, o acesso direto voltou a funcionar. Como o *pipeline* registra a proveniência de cada coleta, foi possível acompanhar a troca e verificar que os valores das duas origens coincidem."),
  P("**Infraestrutura local indisponível.** A virtualização desabilitada no computador impediu o uso do Docker. A mudança para banco gerenciado e execução na nuvem acabou fortalecendo o projeto, pois garantiu a coleta contínua mesmo com o computador desligado."),
  P("**Defeitos nas próprias fontes.** Dados congelados, valores fisicamente improváveis, dias não publicados e uma data duplicada na PTAX exigiram regras de validação e de qualidade calibradas com dados reais, como o piso de volatilidade da regra de saltos, que reduziu de 160 para 9 os alarmes na soja. A própria checagem de completude revelou que a janela de reconsulta não alcançava lacunas no meio da série; a janela da NASA foi ampliada para 30 dias."),
  P("**Erro de unidade na precipitação da NASA.** Entre 20 e 26/10/2026, a precipitação chegou ao *pipeline* exatamente 24 vezes maior que o valor correto, padrão compatível com a conversão indevida de uma taxa horária em total diário. A validação de entrada rejeitou os quatro valores acima do limite físico de 500 mm/dia (até 1.108 mm), e o registro de revisões preservou o histórico completo do episódio, inclusive a correção feita pela fonte em 26/10. Contudo, 11 valores de 11 a 18/09/2026 em Cascavel/PR e Rio Verde/GO, que já haviam saído da janela de reconsulta de 30 dias quando a fonte corrigiu os dados, permanecem inflados no banco (por exemplo, 422,88 mm em Cascavel/PR, cujo máximo histórico é de 129 mm). O episódio expôs uma lacuna das checagens: a regra de faixa típica avalia a mediana anual e não detecta valores isolados implausíveis abaixo do limite físico. Os ajustes identificados, ainda não implementados, são uma regra de plausibilidade baseada no histórico de cada série e o comando de reprocessamento, que permitirá recoletar a janela afetada e corrigir esses valores."),
  P("**Atrasos e alertas da execução agendada.** O agendador do GitHub Actions atrasou as execuções em até 23,4 horas, e a tolerância de 7 dias de defasagem mostrou-se estreita para a radiação solar da NASA, que gerou 8 alertas no período. Os atrasos não causaram perda de dados graças à janela de reconsulta, mas atrasam a atualização das previsões; como ajustes futuros, consideram-se uma tolerância específica para a radiação e um agendador externo que dispare o fluxo no horário. Além disso, o GitHub desativa execuções agendadas em repositórios públicos após 60 dias sem atividade no repositório (GITHUB, 2026), o que exige atenção para a coleta não ser interrompida."),
  P("**Vazamento de informação no aprendizado de máquina.** Em séries temporais, é fácil treinar o modelo com informação do futuro sem perceber. Adotaram-se a validação *walk-forward* e testes automatizados que verificam a ausência de vazamento; a validação cruzada *k-fold* temporal, solicitada pelo orientador, foi analisada conceitualmente, mas sua implementação ficou para o TCC (seção 3.11)."),
  P("**Segurança e publicação.** Por padrão, as tabelas do Supabase ficam expostas na API pública. Foram configuradas regras de segurança em nível de linha e um usuário somente leitura para o painel. Na publicação, dois erros só apareceram no ambiente de nuvem, entre eles um caractere de porcentagem no esquema que interrompia a criação do banco, e foram corrigidos e cobertos por teste ou documentação."),
  P("**Atividades não concluídas.** O comando de reprocessamento, os testes de integração com banco, a documentação de uso e a validação cruzada *k-fold* não foram concluídos no prazo da disciplina. As etapas de coleta, armazenamento, agendamento e qualidade haviam sido concluídas antes do previsto, o que permitiu antecipar o experimento e desenvolver o painel; no período final, porém, essas quatro atividades não passaram do planejamento técnico registrado e são apresentadas como trabalhos futuros."),
];

// ---------------------------------------------------------------- 6 Considerações finais
const consideracoes = [
  H1("6 Considerações finais"),
  P("O estágio respondeu afirmativamente à questão que o orientou: com fontes públicas e infraestrutura gratuita, foi possível construir e manter um conjunto de dados diário, consistente e auditável de preços agrícolas, câmbio e clima. O *pipeline* opera de forma automática desde 27/09/2026, com 71 execuções e todas as coletas concluídas, e mantém 25 séries diárias com histórico desde 2004. O objetivo geral e cinco dos seis objetivos específicos foram atingidos; a disponibilização do conjunto de dados foi atingida parcialmente, pela falta da documentação de uso."),
  P("Dois resultados merecem destaque. O primeiro é o valor prático do controle de qualidade e da rastreabilidade: as checagens e o registro de revisões identificaram defeitos reais nas fontes, como o preço congelado da soja e o erro de unidade na precipitação da NASA, que contaminariam silenciosamente qualquer modelo treinado sobre esses dados. O segundo é a confirmação de que o conjunto de dados permite treinar e avaliar modelos sem vazamento temporal, com ganho consistente sobre a previsão ingênua no milho e um resultado negativo, mas informativo, na soja, cuja explicação econômica indica as informações que faltam ao conjunto de dados."),
  P("Entre as limitações, destacam-se o período curto de avaliação das previsões diárias, a faixa de incerteza que subestimou a variação em tendência forte, os 11 valores de precipitação ainda inflados e a ausência do reprocessamento e dos testes de integração com banco. Como trabalhos futuros, no TCC, propõem-se: implementar o comando de reprocessamento e os testes de integração, corrigindo os valores afetados; criar uma regra de plausibilidade para as séries climáticas; redigir o README e o documento de arquitetura; formalizar a validação cruzada *k-fold* temporal e usá-la no ajuste de hiperparâmetros e na calibração da faixa de incerteza; e incorporar novas fontes, como contratos futuros, prêmios de exportação e estimativas de safra. A arquitetura baseada em catálogo de séries permite incorporar essas fontes sem alterações estruturais."),
];

// ---------------------------------------------------------------- Referências (NBR 6023)
const referencias = [
  H1c("REFERÊNCIAS"),
  ...[
    "AGROBR. **Repositório do projeto agrobr**. GitHub, 2026. Disponível em: https://github.com/bruno-portfolio/agrobr. Acesso em: 24 out. 2026.",
    "B3. **FAQ – B3 for Developers**. São Paulo: B3, 2026. Disponível em: https://developers.b3.com.br/faq. Acesso em: ago. 2026.",
    "BANCO CENTRAL DO BRASIL. **Portal de Dados Abertos**: cotações de câmbio PTAX. Brasília: BCB, 2026. Disponível em: https://dadosabertos.bcb.gov.br. Acesso em: 24 out. 2026.",
    "BERGMEIR, Christoph; BENÍTEZ, José M. On the use of cross-validation for time series predictor evaluation. **Information Sciences**, [*s. l.*], v. 191, p. 192-213, 2012.",
    "CEPEA – CENTRO DE ESTUDOS AVANÇADOS EM ECONOMIA APLICADA. **Indicador da soja CEPEA/ESALQ – Paranaguá**. Piracicaba: ESALQ/USP, 2026a. Disponível em: https://www.cepea.esalq.usp.br/br/indicador/soja.aspx. Acesso em: 24 out. 2026.",
    "CEPEA – CENTRO DE ESTUDOS AVANÇADOS EM ECONOMIA APLICADA. **Indicador do milho ESALQ/B3**. Piracicaba: ESALQ/USP, 2026b. Disponível em: https://www.cepea.esalq.usp.br/br/indicador/milho.aspx. Acesso em: 24 out. 2026.",
    "CHEN, Tianqi; GUESTRIN, Carlos. XGBoost: a scalable tree boosting system. *In*: ACM SIGKDD INTERNATIONAL CONFERENCE ON KNOWLEDGE DISCOVERY AND DATA MINING, 22., 2016, San Francisco. **Proceedings** [...]. New York: ACM, 2016. p. 785-794.",
    "CHUGANI, Vinod. **A comprehensive guide to k-fold cross validation**. DataCamp, 21 jun. 2024. Disponível em: https://www.datacamp.com/tutorial/k-fold-cross-validation. Acesso em: 24 out. 2026.",
    "CONAB – COMPANHIA NACIONAL DE ABASTECIMENTO. **Preços agropecuários**. Brasília: CONAB, 2026. Disponível em: https://www.conab.gov.br/info-agro/precos. Acesso em: ago. 2026.",
    "FAMA, Eugene F. Efficient capital markets: a review of theory and empirical work. **The Journal of Finance**, [*s. l.*], v. 25, n. 2, p. 383-417, 1970.",
    "FRANÇA, Wenzo Rithelly Carvalho; LIMA, Alexandre Vasconcelos. Previsão de preços de commodities utilizando inteligência artificial: integração de séries históricas e análise de notícias com redes LSTM. **REGEN – Revista de Gestão, Economia e Negócios**, Brasília, v. 5, n. 2, 2026. Disponível em: https://www.portaldeperiodicos.idp.edu.br/regen/article/view/9182. Acesso em: 6 dez. 2026.",
    "GITHUB. **GitHub Actions documentation**. 2026. Disponível em: https://docs.github.com/actions. Acesso em: 24 out. 2026.",
    "HYNDMAN, Rob J.; ATHANASOPOULOS, George. **Forecasting**: principles and practice. 3. ed. Melbourne: OTexts, 2021. Disponível em: https://otexts.com/fpp3/. Acesso em: 24 out. 2026.",
    "LUDOVICO, Sergio Nunes *et al*. Previsão de preços de commodities agrícolas via algoritmos de aprendizagem de máquina. **Sigmae**, Alfenas, v. 11, n. 2, p. 45-69, 2023. DOI: 10.29327/2520355.11.2-5.",
    "MAXIR, Henrique dos Santos; SUZUKI, Adriano Kamimura. Método ensemble para previsão do preço e da produção de milho no Brasil: um estudo comparativo entre modelos econométricos e de aprendizado de máquina. *In*: ENCONTRO NACIONAL DE ECONOMIA, 2025. **Anais** [...]. [*S. l.*]: ANPEC, 2025. Disponível em: https://www.anpec.org.br/encontro/2025/submissao/files_I/i8-b757e1492679db0e8f3c9b33fbc039e2.pdf. Acesso em: 6 dez. 2026.",
    "NASA. **POWER Project**: Prediction Of Worldwide Energy Resources. Hampton: NASA Langley Research Center, 2026. Disponível em: https://power.larc.nasa.gov. Acesso em: 24 out. 2026.",
    "PORTO, Bruno Matos. Previsão de preços das commodities agrícolas: uma revisão bibliométrica sobre modelos. **Revista de Gestão e Secretariado**, São Paulo, v. 13, n. 3, p. 881-912, 2022. DOI: 10.7769/gesec.v13i3.1380.",
    "STREAMLIT. **Streamlit documentation**. 2026. Disponível em: https://docs.streamlit.io. Acesso em: 24 out. 2026.",
    "SUPABASE. **Supabase documentation**. 2026. Disponível em: https://supabase.com/docs. Acesso em: 24 out. 2026.",
    "TASHMAN, Leonard J. Out-of-sample tests of forecasting accuracy: an analysis and review. **International Journal of Forecasting**, [*s. l.*], v. 16, n. 4, p. 437-450, 2000.",
    "THE POSTGRESQL GLOBAL DEVELOPMENT GROUP. **PostgreSQL 17 documentation**. 2026. Disponível em: https://www.postgresql.org/docs/17/. Acesso em: 24 out. 2026.",
  ].map((ref) => new Paragraph({ alignment: AlignmentType.LEFT, spacing: { line: 240, after: 240 }, children: runs(ref, corpo) })),
];

// ---------------------------------------------------------------- Apêndices
const apendices = [
  H1c("APÊNDICE A – ESTRUTURA DO BANCO DE DADOS"),
  P("O Quadro 3 descreve as tabelas e visões do banco. O esquema completo está no arquivo src/agro_pipeline/db/schema.sql do repositório."),
  ...quadro("Tabelas e visões do banco de dados",
    ["Objeto", "Conteúdo", "Papel no *pipeline*"],
    [
      ["fonte", "Fontes de dados, com endereço e licença", "Catálogo"],
      ["serie", "25 séries, com categoria, unidade, calendário e limites físicos", "Catálogo; parametriza a validação e a qualidade"],
      ["execucao", "Uma linha por rodada: modo, *status*, ambiente e versão do código", "Auditoria da operação"],
      ["coleta", "Uma linha por chamada a uma fonte, com o conteúdo bruto recebido, tentativas, rejeições e proveniência", "Camada bruta e rastreabilidade"],
      ["observacao", "Valor de cada série em cada data, com a coleta de origem", "Dados curados"],
      ["observacao_revisao", "Valor anterior e novo quando a fonte altera uma data já gravada", "Histórico de revisões"],
      ["checagem_qualidade", "Resultado de cada regra de qualidade por série e execução", "Monitoramento da qualidade"],
      ["ml_execucao, ml_previsao, ml_metrica, ml_importancia", "Execuções, previsões, métricas e importância das variáveis do experimento", "Resultados do experimento, lidos pelo painel"],
      ["vw_observacao", "Observações com os atributos da série", "Consulta"],
      ["vw_dataset_diario", "Uma linha por dia e uma coluna por série, gerada a partir do catálogo", "Conjunto de dados para modelagem"],
    ],
    [2571, 3800, 2700]),
  H1c("APÊNDICE B – CATÁLOGO DE SÉRIES E REGRAS DE QUALIDADE"),
  P("O Quadro 4 resume o catálogo de séries e os parâmetros usados pela validação e pelas checagens; o Quadro 5 descreve as regras de qualidade."),
  ...quadro("Catálogo de séries",
    ["Grupo", "Séries", "Unidade", "Calendário", "Limite físico", "Defasagem máxima"],
    [
      ["Preço (CEPEA)", "Soja – Paranaguá/PR; milho – Campinas/SP", "R$/saca de 60 kg", "Pregões da B3, exceto 24/12 e 31/12", "Maior que zero", "3 dias úteis"],
      ["Câmbio (BCB)", "PTAX venda e compra", "R$/US$", "Pregões da B3", "Maior que zero", "2 dias úteis"],
      ["Clima (NASA POWER)", "Temperatura média, máxima e mínima", "°C", "Dias corridos", "−10 a 50 (mínima: −15 a 45)", "7 dias"],
      ["Clima (NASA POWER)", "Precipitação", "mm/dia", "Dias corridos", "0 a 500", "7 dias"],
      ["Clima (NASA POWER)", "Umidade relativa", "%", "Dias corridos", "0 a 100", "7 dias"],
      ["Clima (NASA POWER)", "Radiação solar", "MJ/m²/dia", "Dias corridos", "0 a 45", "7 dias"],
      ["Clima (NASA POWER)", "Velocidade do vento", "m/s", "Dias corridos", "0 a 40", "7 dias"],
    ],
    [1771, 1900, 1100, 1600, 1300, 1400],
    { notas: ["Nota: as sete variáveis climáticas são coletadas em Sorriso/MT, Rio Verde/GO e Cascavel/PR, totalizando 21 séries."] }),
  ...quadro("Regras de qualidade aplicadas a cada execução",
    ["Regra", "Aplica-se a", "Severidade", "Reprova quando"],
    [
      ["Completude", "Todas as séries", "Aviso", "Falta algum dia esperado nos últimos 30 dias"],
      ["Defasagem", "Todas as séries", "Erro (encerra o fluxo com alerta)", "Os dias sem dado novo superam a defasagem máxima da série"],
      ["Saltos", "Preço e câmbio", "Aviso", "O *z-score* robusto do retorno diário supera 6 nos últimos 30 dias (piso de 1% ao dia)"],
      ["Valores repetidos", "Preço e câmbio", "Aviso", "Há 5 ou mais dias seguidos com o mesmo valor nos últimos 30 dias"],
      ["Faixa típica", "Clima", "Aviso", "A mediana dos últimos 365 dias sai da faixa típica da variável"],
      ["Rejeições e revisões", "Execução", "Informativa", "Não reprova; contabiliza os registros rejeitados e revisados"],
    ],
    [1700, 1700, 2000, 3671]),
  H1c("APÊNDICE C – COMANDOS DO *PIPELINE*"),
  P("O *pipeline* é operado por uma interface de linha de comando (python -m agro_pipeline <comando>), descrita no Quadro 6. O código-fonte está disponível em:"),
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: espaco, children: [link("https://github.com/pedrofamaral/Automacao_Coleta_Agro", "https://github.com/pedrofamaral/Automacao_Coleta_Agro")] }),
  ...quadro("Comandos do *pipeline*",
    ["Comando", "Função"],
    [
      ["init-db", "Cria ou atualiza o esquema e sincroniza o catálogo de séries (idempotente)"],
      ["run", "Coleta incremental com janela de reconsulta, validação, gravação e checagens de qualidade"],
      ["backfill", "Coleta o histórico completo, desde 2004"],
      ["qualidade", "Executa apenas as checagens de qualidade sobre o banco"],
      ["experimento", "Executa o experimento de previsão e grava os resultados no banco e em arquivos"],
      ["criar-usuario-painel", "Cria ou atualiza o usuário somente leitura usado pelo painel"],
    ],
    [2571, 6500]),
];

// ---------------------------------------------------------------- documento
const doc = new Document({
  creator: ALUNO,
  title: "Relatório Final de Estágio Obrigatório",
  description: TITULO,
  styles: {
    default: {
      document: { run: { font: FONTE, size: 24 } },
      heading1: { run: { font: FONTE, size: 24, bold: true, color: "000000" },
                  paragraph: { spacing: { before: 0, after: 360, line: 360 }, keepNext: true, pageBreakBefore: true } },
      heading2: { run: { font: FONTE, size: 24, bold: true, color: "000000" },
                  paragraph: { spacing: { before: 240, after: 120, line: 360 }, keepNext: true } },
    },
    paragraphStyles: [
      { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", run: { font: FONTE, size: 24 },
        paragraph: { spacing: { before: 60, after: 60 } } },
      { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", run: { font: FONTE, size: 24 },
        paragraph: { spacing: { before: 0, after: 60 }, indent: { left: 240 } } },
    ],
  },
  numbering: {
    config: [{ reference: "alineas", levels: [
      { level: 0, format: LevelFormat.LOWER_LETTER, text: "%1)", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
    ] }],
  },
  sections: [
    { properties: { page: PAGINA }, children: capa },
    {
      // Pré-textuais: contados a partir da folha de rosto, sem número impresso.
      properties: { type: SectionType.NEXT_PAGE, page: { ...PAGINA, pageNumbers: { start: 1 } } },
      headers: { default: new Header({ children: [new Paragraph({ children: [] })] }) },
      children: [...folhaRosto, ...resumo, ...sumario],
    },
    {
      // Textuais e pós-textuais: número no canto superior direito.
      properties: { type: SectionType.NEXT_PAGE, page: PAGINA },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        children: [new TextRun({ children: [PageNumber.CURRENT], font: FONTE, size: 20 })] })] }) },
      children: [...introducao, ...objetivos, ...atividades, ...resultados, ...dificuldades, ...consideracoes,
                 ...referencias, ...apendices],
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(saida, buf);
  console.log(`gerado: ${saida} (${nFig} figuras, ${nTab} tabelas, ${nQuadro} quadros)`);
});
