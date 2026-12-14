// Gera o Relatório Preliminar de Estágio Obrigatório (.docx) no formato do modelo da PUC Minas.
// Uso: node gerar_relatorio.js <pasta com node_modules/docx> <saida.docx>
const path = require("path");
const fs = require("fs");
const modulos = process.argv[2];
const saida = process.argv[3] || path.join(__dirname, "Relatorio_Preliminar_Estagio_Pedro_Amaral.docx");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, Header, Footer,
  AlignmentType, HeadingLevel, WidthType, ShadingType, BorderStyle, PageNumber, LevelFormat,
  PageBreak, VerticalAlign, ExternalHyperlink,
} = require(path.join(modulos, "node_modules", "docx"));

const RAIZ = path.resolve(__dirname, "..", "..");
const FONTE = "Arial";
const LARGURA = 9072; // 16 cm úteis (A4, margens 3/2 cm), em DXA
const CINZA = "7F7F7F";

// ---------------------------------------------------------------- utilitários de texto
// Texto com **negrito** e _itálico_ simples.
function runs(texto, base = {}) {
  const partes = texto.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).filter(Boolean);
  return partes.map((p) => {
    if (p.startsWith("**")) return new TextRun({ text: p.slice(2, -2), bold: true, font: FONTE, ...base });
    if (p.startsWith("_") && p.endsWith("_") && p.length > 2)
      return new TextRun({ text: p.slice(1, -1), italics: true, font: FONTE, ...base });
    return new TextRun({ text: p, font: FONTE, ...base });
  });
}
const corpo = { size: 24 }; // 12 pt
const espaco = { line: 360, before: 0, after: 160 }; // 1,5

const P = (texto, opts = {}) =>
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: espaco, children: runs(texto, corpo), ...opts });
const H1 = (texto) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: texto, font: FONTE })] });
const H2 = (texto) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: texto, font: FONTE })] });
const item = (texto, nivel = 0) =>
  new Paragraph({ numbering: { reference: "marcadores", level: nivel }, alignment: AlignmentType.JUSTIFIED,
                  spacing: { line: 360, after: 80 }, children: runs(texto, corpo) });
// Campo da estrutura das atividades: "Objetivo da etapa: ..."
const campo = (rotulo, texto) =>
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: espaco,
                  children: [new TextRun({ text: rotulo + ": ", bold: true, font: FONTE, ...corpo }), ...runs(texto, corpo)] });

const legenda = (texto) =>
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext: true,
                  children: [new TextRun({ text: texto, font: FONTE, size: 20 })] });
const fonte = (texto = "Fonte: elaboração própria (2026).") =>
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 40, after: 280 },
                  children: [new TextRun({ text: texto, font: FONTE, size: 18, color: "404040" })] });

// ---------------------------------------------------------------- figuras e tabelas
let nFig = 0, nTab = 0, nQuadro = 0;

function dimensoesPng(arquivo) {
  const b = fs.readFileSync(arquivo);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), dados: b };
}

function figura(arquivo, titulo, larguraPx = 600, fonteTxt) {
  nFig += 1;
  const { w, h, dados } = dimensoesPng(path.join(RAIZ, arquivo));
  let lw = larguraPx, lh = Math.round((h / w) * larguraPx);
  const maxAlt = 820;
  if (lh > maxAlt) { lw = Math.round(lw * maxAlt / lh); lh = maxAlt; }
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 0 }, keepNext: true,
                    children: [new ImageRun({ type: "png", data: dados, transformation: { width: lw, height: lh },
                                              altText: { title: titulo, description: titulo, name: `figura${nFig}` } })] }),
    legenda(`Figura ${nFig} – ${titulo}`),
    fonte(fonteTxt),
  ];
}

const borda = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
const bordas = { top: borda, bottom: borda, left: borda, right: borda };

function tabela(cabecalho, linhas, larguras, { tamanho = 18 } = {}) {
  const soma = larguras.reduce((a, b) => a + b, 0);
  if (soma !== LARGURA) throw new Error(`larguras somam ${soma}, esperado ${LARGURA}`);
  const cel = (texto, i, { header = false, zebra = false } = {}) =>
    new TableCell({
      width: { size: larguras[i], type: WidthType.DXA },
      borders: bordas,
      verticalAlign: VerticalAlign.CENTER,
      shading: header ? { fill: "3F3F3F", type: ShadingType.CLEAR, color: "auto" }
                      : zebra ? { fill: "F2F2F2", type: ShadingType.CLEAR, color: "auto" } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ alignment: header ? AlignmentType.CENTER : AlignmentType.LEFT, keepNext: true,
                                 children: runs(String(texto), { size: tamanho, ...(header ? { bold: true, color: "FFFFFF" } : {}) }) })],
    });
  return new Table({
    width: { size: LARGURA, type: WidthType.DXA },
    columnWidths: larguras,
    rows: [
      new TableRow({ tableHeader: true, children: cabecalho.map((t, i) => cel(t, i, { header: true })) }),
      ...linhas.map((l, j) => new TableRow({ cantSplit: true, children: l.map((t, i) => cel(t, i, { zebra: j % 2 === 1 })) })),
    ],
  });
}
const tituloTabela = (tipo, titulo) => {
  let n;
  if (tipo === "Tabela") n = ++nTab; else n = ++nQuadro;
  return new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 200, after: 80 },
                         children: [new TextRun({ text: `${tipo} ${n} – ${titulo}`, font: FONTE, size: 20 })] });
};
const link = (texto, url) =>
  new ExternalHyperlink({ link: url, children: [new TextRun({ text: texto, style: "Hyperlink", font: FONTE, ...corpo })] });

// ---------------------------------------------------------------- capa
const linhaCapa = (texto, tam, { bold = false, italics = false, antes = 0 } = {}) =>
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: antes, after: 60 },
                  children: [new TextRun({ text: texto, font: FONTE, size: tam, bold, italics })] });

const capa = [
  linhaCapa("Pontifícia Universidade Católica de Minas Gerais", 28, { bold: true }),
  linhaCapa("Campus Poços de Caldas", 26, { bold: true, italics: true }),
  linhaCapa("Curso de Ciência da Computação", 28, { bold: true }),
  linhaCapa("Relatório Preliminar de Estágio Obrigatório", 44, { bold: true, antes: 2600 }),
  linhaCapa("Pipeline Automatizado de Coleta e Estruturação de Dados Públicos do Agronegócio Brasileiro", 32, { bold: true, antes: 300 }),
  linhaCapa("Ciência da Computação", 24, { bold: true, antes: 120 }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 2400, after: 60 },
                  children: [new TextRun({ text: "Aluno: ", bold: true, font: FONTE, size: 22 }), new TextRun({ text: "Pedro Henrique Franco Moreira Amaral", font: FONTE, size: 22 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 },
                  children: [new TextRun({ text: "Orientador: ", bold: true, font: FONTE, size: 22 }), new TextRun({ text: "Prof. Leonardo Melo", font: FONTE, size: 22 })] }),
  linhaCapa("2º semestre de 2026", 22, { antes: 600 }),
];

// ---------------------------------------------------------------- conteúdo
const conteudo = [
  // 1 Introdução -----------------------------------------------------------------------------
  H1("1 Introdução"),
  P("O agronegócio ocupa posição central na economia brasileira, e a formação dos preços agrícolas depende de fatores como a oferta e a demanda internacionais, a taxa de câmbio e as condições climáticas das regiões produtoras. Diversas instituições públicas disponibilizam dados sobre esses fatores, como o Centro de Estudos Avançados em Economia Aplicada (CEPEA/ESALQ-USP), o Banco Central do Brasil (BCB) e a agência espacial norte-americana (NASA). Essas informações, porém, encontram-se dispersas, em formatos heterogêneos e, em alguns casos, acessíveis apenas por consultas pontuais, sem um histórico consolidado e verificado que possa ser usado diretamente em modelos de previsão. O levantamento de soluções de mercado realizado na proposta (SciCrop, Sapiens Agro, Climate FieldView e GoFlux) mostrou que as plataformas de inteligência artificial disponíveis para o agronegócio são fechadas, com infraestrutura de dados própria, e não identificou um pipeline aberto e documentado que colete e estruture continuamente esses dados públicos brasileiros."),
  P("Durante a execução do projeto, essa dificuldade confirmou-se na prática. A biblioteca **agrobr**, que unifica o acesso a fontes públicas brasileiras, retorna apenas os quinze dias úteis mais recentes dos indicadores do CEPEA; a construção do histórico depende, portanto, de um processo próprio de coleta e persistência. Além disso, as checagens implementadas revelaram problemas nas próprias fontes, como um período de 82 dias úteis em que o preço da soja em reais permaneceu congelado, o que reforça a necessidade de controle de qualidade antes de qualquer modelagem."),
  P("Nesse contexto, este estágio desenvolve um **pipeline automatizado de coleta, tratamento e estruturação de dados públicos do agronegócio**, cujo produto é um conjunto de dados diário e historicamente consistente, destinado a apoiar, no Trabalho de Conclusão de Curso (TCC), o desenvolvimento de modelos de previsão de preços. Até o momento, o pipeline coleta diariamente os indicadores de preço da soja e do milho, a cotação do dólar (PTAX) e sete variáveis climáticas em três regiões produtoras, com histórico desde 2004; valida e armazena os dados em banco relacional na nuvem; executa checagens automáticas de qualidade; e alimenta um experimento de previsão com aprendizado de máquina, retreinado a cada dia."),

  // 2 Objetivos -------------------------------------------------------------------------------
  H1("2 Objetivos"),
  H2("2.1 Objetivo geral"),
  P("Desenvolver um pipeline automatizado de coleta, tratamento e estruturação de dados públicos de preços agrícolas e variáveis relacionadas (câmbio e clima), disponibilizando um dataset historicamente consistente e validado para uso em análises preditivas futuras."),
  H2("2.2 Objetivos específicos"),
  item("Mapear e avaliar as fontes públicas de dados disponíveis (CEPEA, CONAB, IBGE, B3, NASA POWER)."),
  item("Definir um modelo de dados (schema) para armazenar preços, câmbio e clima de forma normalizada e consistente."),
  item("Construir um pipeline ETL automatizado e agendado que colete e armazene os dados periodicamente."),
  item("Implementar checagens de qualidade de dados, como tratamento de valores ausentes, duplicatas e inconsistências."),
  item("Validar a utilidade do dataset construído por meio de um experimento simples de previsão (modelo baseline), demonstrando sua aptidão para uso em trabalhos futuros de aprendizado de máquina."),
  item("Disponibilizar o dataset estruturado, documentado e consultável, em banco de dados e/ou exportação em CSV/parquet."),
  H2("2.3 Alterações em relação à proposta"),
  P("Os objetivos foram mantidos. Ajustes de escopo e de tecnologia foram realizados a partir do que se verificou na execução:"),
  item("**Fontes:** CONAB, IBGE e B3 ficaram fora da primeira versão: a biblioteca agrobr não oferece preço diário da CONAB, a produção agrícola do IBGE tem periodicidade anual e a API oficial da B3 é restrita a clientes institucionais. O Banco Central (PTAX) foi incorporado como fonte de câmbio."),
  item("**Coleta:** em vez de raspagem com requests/BeautifulSoup, a coleta usa a biblioteca agrobr e o download direto da planilha histórica oficial do CEPEA."),
  item("**Armazenamento:** o PostgreSQL com TimescaleDB em Docker local foi substituído por PostgreSQL gerenciado (Supabase). A virtualização do computador de desenvolvimento está indisponível, e a coleta contínua exige um banco sempre acessível. O TimescaleDB mostrou-se desnecessário para o volume de cerca de 200 mil registros."),
  item("**Orquestração:** em vez de cron ou Apache Airflow, o pipeline é agendado no GitHub Actions, que o executa na nuvem independentemente do computador do desenvolvedor e sem a necessidade de manter um servidor de orquestração."),
  item("**Acréscimo:** foi desenvolvido um painel web (Streamlit) como ferramenta de apoio ao acompanhamento da operação, da qualidade e do experimento. Ele não constitui o dashboard de produto, que permanece fora do escopo."),

  // 3 Atividades -------------------------------------------------------------------------------
  H1("3 Atividades desenvolvidas"),
  H2("3.1 Síntese do andamento das atividades"),
  tituloTabela("Quadro", "Síntese do andamento das atividades"),
  tabela(
    ["Atividade prevista na proposta", "Situação", "Trabalho realizado", "Resultado ou evidência"],
    [
      ["1. Revisão bibliográfica", "Em andamento", "Trabalhos sobre previsão de preços de commodities; estudo de validação em séries temporais", "Referências na seção 8"],
      ["2. Levantamento das fontes", "Concluída", "Avaliação de CEPEA, CONAB, IBGE, B3, NASA POWER e BCB com consultas reais", "Histórico disponível desde 2004"],
      ["3. Modelagem do banco de dados", "Concluída", "Esquema normalizado com catálogo de séries, camada bruta e auditoria", "Figura 1"],
      ["4. Implementação dos coletores", "Concluída", "6 coletores independentes com gravação idempotente", "197.022 observações carregadas"],
      ["5. Orquestração e agendamento", "Concluída", "Execução diária no GitHub Actions", "28 de 28 execuções com sucesso"],
      ["6. Validação e qualidade dos dados", "Concluída", "Validação de entrada e 5 regras automáticas de qualidade", "Defeitos reais encontrados nas fontes"],
      ["7. Experimento de validação (ML)", "Concluída", "XGBoost × previsão ingênua, validação walk-forward", "Milho: erro 6–8% menor que o ingênuo"],
      ["8. Testes de robustez", "Em andamento", "30 testes automatizados e operação contínua", "Falta reprocessamento com banco"],
      ["9. Documentação", "Em andamento", "Registro de decisões e resultados do experimento", "Falta README e documento de arquitetura"],
      ["Painel de acompanhamento (complementar)", "Concluída", "Painel web com operação, qualidade, exploração e previsão", "Figuras 2 a 8"],
    ],
    [2340, 1300, 2832, 2600],
  ),
  fonte(),

  H2("3.2 Revisão bibliográfica"),
  campo("Objetivo da etapa", "estudar arquiteturas de pipelines de dados e fundamentos de séries temporais agrícolas e de sua previsão."),
  campo("Atividades realizadas", "na fase de proposta, foram levantados trabalhos sobre previsão de preços de commodities agrícolas com aprendizado de máquina, publicados nos anais da ANPEC (2025) e do SBAI e nas revistas Sigmae (UNIFAL-MG), Regen (IDP) e de Gestão e Secretariado, além de soluções de mercado do setor. Durante a execução, estudou-se a validação de modelos em séries temporais, em especial a validação walk-forward e a validação cruzada k-fold (CHUGANI, 2024; HYNDMAN; ATHANASOPOULOS, 2021)."),
  campo("Métodos, ferramentas e recursos", "Google Scholar, SciELO, Portal de Periódicos CAPES e documentação técnica das ferramentas."),
  campo("Resultados ou evidências", "fundamentação das escolhas do experimento: comparação obrigatória com a previsão ingênua, validação temporal sem embaralhamento e uso do XGBoost como modelo de referência."),
  campo("Pendências", "aprofundar a revisão sobre arquiteturas de pipelines de dados e sobre validação cruzada temporal para o relatório final."),

  H2("3.3 Levantamento das fontes"),
  campo("Objetivo da etapa", "avaliar as fontes públicas previstas quanto a formato, frequência, profundidade do histórico e confiabilidade."),
  campo("Atividades realizadas", "configuração do ambiente Python e do repositório Git; consultas reais às fontes por meio da biblioteca agrobr e investigação da profundidade do histórico disponível em cada uma."),
  campo("Métodos, ferramentas e recursos", "Python 3.13, agrobr 1.1.0, pandas, httpx, Git e GitHub."),
  campo("Resultados ou evidências", "constatou-se que a agrobr retorna apenas 15 dias úteis do CEPEA. Identificou-se a planilha histórica oficial do CEPEA, que fornece a série completa: soja desde 13/03/2006 e milho desde 02/08/2004, com valores idênticos aos da agrobr nos dias coincidentes. A PTAX está disponível desde 2004, e a NASA POWER, desde 1981 (utilizada a partir de 2004). Quanto às demais fontes previstas, a agrobr não oferece preço diário da CONAB (apenas estimativas mensais de safra), a produção agrícola do IBGE tem periodicidade anual e a API oficial da B3 é restrita a clientes institucionais (B3, [s.d.]); essas fontes ficaram para etapas posteriores."),
  campo("Pendências", "nenhuma."),

  H2("3.4 Modelagem do banco de dados"),
  campo("Objetivo da etapa", "definir um esquema que armazene as séries com histórico, permita rastrear a origem de cada valor e acomode novas fontes sem retrabalho."),
  campo("Atividades realizadas", "adotou-se um modelo \"longo\": uma tabela de catálogo (série) e uma de observações (série, data, valor), de modo que preço, câmbio e clima compartilham a mesma estrutura. Foram criadas tabelas de operação (execução e coleta, esta com o conteúdo bruto recebido de cada fonte), de revisões (valores corrigidos retroativamente pelas fontes) e de checagens de qualidade. O conjunto de dados para modelagem é uma visão com uma linha por dia e uma coluna por série, gerada automaticamente a partir do catálogo. No Supabase, a segurança em nível de linha (RLS) bloqueia o acesso anônimo da API pública, e um usuário somente leitura atende o painel."),
  campo("Métodos, ferramentas e recursos", "PostgreSQL 17 (Supabase), SQLAlchemy e psycopg."),
  campo("Resultados ou evidências", "esquema idempotente (pode ser reaplicado sem efeitos colaterais), com 3 fontes e 25 séries catalogadas. A Figura 1 apresenta a arquitetura resultante."),
  campo("Pendências", "nenhuma."),
  ...figura("docs/relatorio/arquitetura.png", "Arquitetura do pipeline de dados"),

  H2("3.5 Implementação dos coletores"),
  campo("Objetivo da etapa", "buscar os dados de cada fonte de forma independente, validá-los e gravá-los sem duplicidade."),
  campo("Atividades realizadas", "foram implementadas seis tarefas de coleta: soja e milho (CEPEA), dólar PTAX (BCB) e clima em Sorriso/MT, Rio Verde/GO e Cascavel/PR (NASA POWER). O coletor do CEPEA é híbrido: usa a planilha oficial para o histórico e a agrobr para a coleta diária, com retorno automático à planilha em caso de falha. Cada busca tem até três tentativas com espera crescente, e a falha de uma fonte não interrompe as demais. Antes da gravação, uma validação de entrada rejeita valores nulos, datas futuras, valores fora de limites físicos, unidades ou praças divergentes e duplicatas, registrando o motivo. A gravação é idempotente: insere apenas o que é novo e registra como revisão o valor que a fonte tenha alterado."),
  campo("Métodos, ferramentas e recursos", "Python, agrobr, pandas, xlrd (leitura da planilha do CEPEA), carga em lote no PostgreSQL (COPY)."),
  campo("Resultados ou evidências", "a carga histórica inseriu 196.412 observações em 2 min 54 s. Uma segunda execução, logo em seguida, inseriu 0 e revisou 0 registros, o que comprova a idempotência. Os valores do CEPEA obtidos pela agrobr coincidiram com os da planilha oficial."),
  campo("Pendências", "nenhuma."),

  H2("3.6 Orquestração e agendamento"),
  campo("Objetivo da etapa", "garantir a coleta diária sem intervenção manual."),
  campo("Atividades realizadas", "configurou-se um fluxo no GitHub Actions que, todos os dias às 19h (horário de Brasília), sincroniza o esquema, executa a coleta incremental, roda as checagens de qualidade e retreina o modelo do experimento. A credencial do banco é armazenada como segredo do repositório. Cada execução publica uma tabela-resumo e, em caso de falha, o GitHub envia alerta por e-mail."),
  campo("Métodos, ferramentas e recursos", "GitHub Actions (agendamento cron e integração contínua)."),
  campo("Resultados ou evidências", "**28 de 28 execuções automáticas concluídas com sucesso** entre 27/09 e 23/10/2026, com duração de 11 a 25 segundos (Figura 2)."),
  campo("Pendências", "nenhuma."),

  H2("3.7 Validação e qualidade dos dados"),
  campo("Objetivo da etapa", "impedir a entrada de dados inválidos e detectar automaticamente problemas nos dados já armazenados."),
  campo("Atividades realizadas", "a validação de entrada, descrita na seção 3.5, rejeita os dados inválidos antes da gravação. Sobre os dados já armazenados, que não são alterados, foram implementadas cinco regras de qualidade, parametrizadas pelo catálogo de séries: completude (dias faltantes segundo o calendário de pregões da B3), defasagem (fonte sem dado novo além do tolerado), saltos (variação diária anômala por z-score robusto), valores repetidos (dado congelado) e faixa típica (variáveis climáticas fora do esperado). As regras foram calibradas com os dados reais; por exemplo, o calendário da B3 foi complementado com os dias em que o CEPEA não publica (24/12 e 31/12)."),
  campo("Métodos, ferramentas e recursos", "pandas, numpy e a biblioteca holidays (calendário de pregões da B3)."),
  campo("Resultados ou evidências", "no último lote, 74 de 78 checagens foram aprovadas, com 4 avisos e nenhum erro (Figura 3). As checagens identificaram defeitos reais nas fontes, detalhados na seção 4 (Figura 4)."),
  campo("Pendências", "nenhuma."),

  H2("3.8 Experimento de validação (ML)"),
  campo("Objetivo da etapa", "verificar se o conjunto de dados permite treinar e avaliar modelos de previsão de preços."),
  campo("Atividades realizadas", "o experimento prevê o preço da soja e do milho 1 e 5 pregões à frente. O modelo prevê a variação percentual do preço, depois convertida em reais, porque árvores de decisão não extrapolam além dos valores vistos no treino. As variáveis do dia t usam apenas informação disponível até t: retornos recentes do próprio preço, do outro grão e do dólar, médias móveis, volatilidade, mês e clima acumulado, este com 5 dias de atraso, que é a disponibilidade real da NASA. O trecho em que a soja ficou congelada na fonte foi excluído. A avaliação usa validação walk-forward: para cada ano de 2019 a 2026, o modelo é treinado apenas com os anos anteriores e testado naquele ano. O XGBoost é comparado com a previsão ingênua (\"amanhã igual a hoje\") e com uma previsão sazonal. Os parâmetros foram fixados antes do experimento, sem otimização (400 árvores, profundidade 3, taxa de aprendizado 0,03). Por fim, o modelo passou a ser retreinado diariamente após a coleta, gerando uma previsão a cada dia com faixa de incerteza de 80%."),
  campo("Métodos, ferramentas e recursos", "XGBoost, pandas, matplotlib e testes automatizados de ausência de vazamento temporal."),
  campo("Resultados ou evidências", "apresentados na seção 4 (Tabela 2, Tabela 3 e Figuras 6 a 8)."),
  campo("Pendências", "por orientação do orientador, encontra-se em estudo a validação cruzada _k-fold_ (CHUGANI, 2024). Como os dados são uma série temporal, o _k-fold_ tradicional, que embaralha as observações, não é adequado, pois o modelo seria treinado com informação do futuro; a variante indicada é a divisão temporal (_Time Series Split_), à qual a validação _walk-forward_ atual corresponde, com k = 8. Como próximos passos, pretende-se formalizar essa validação, reportando a média e o desvio padrão do erro entre os _folds_, e usá-la para ajustar os hiperparâmetros do modelo."),

  H2("3.9 Testes de robustez"),
  campo("Objetivo da etapa", "verificar o comportamento do pipeline frente a falhas, reprocessamento e execução contínua."),
  campo("Atividades realizadas", "foram implementados 30 testes automatizados, executados a cada envio de código ao repositório, que cobrem as novas tentativas e o isolamento de falhas entre fontes, as regras de validação e de qualidade, a ausência de vazamento de informação do futuro no experimento e uma regressão encontrada durante o desenvolvimento. A execução contínua foi verificada em operação real."),
  campo("Métodos, ferramentas e recursos", "pytest e GitHub Actions (integração contínua)."),
  campo("Resultados ou evidências", "30 testes aprovados; 28 dias consecutivos de operação sem falha; idempotência verificada na carga histórica."),
  campo("Pendências", "implementar o comando de reprocessamento a partir da camada bruta e os testes de integração com banco (falha de rede simulada, revisão e reprocessamento), em ambiente isolado do banco de produção."),

  H2("3.10 Documentação"),
  campo("Objetivo da etapa", "documentar o pipeline e o dataset e disponibilizá-los de forma consultável."),
  campo("Atividades realizadas", "manteve-se, ao longo do desenvolvimento, um registro datado de decisões técnicas com alternativas consideradas e justificativas. O experimento gera automaticamente um relatório de resultados com tabelas e figuras. O código está versionado em repositório público. O dataset está disponível no banco de dados, consultável por SQL, e pode ser exportado em CSV pelo painel de acompanhamento."),
  campo("Métodos, ferramentas e recursos", "Markdown, Git e GitHub."),
  campo("Resultados ou evidências", "registro de decisões e resultados do experimento disponíveis no repositório."),
  campo("Pendências", "redigir o README (instalação, uso e licenças das fontes) e o documento de arquitetura com a explicação de cada módulo."),

  H2("3.11 Painel de acompanhamento (atividade complementar)"),
  campo("Objetivo da etapa", "permitir acompanhar a operação, a qualidade e o experimento sem consultas manuais ao banco."),
  campo("Atividades realizadas", "desenvolveu-se um painel web com cinco páginas: visão geral do projeto; operação (execuções e coletas); qualidade (checagens e inspeção de séries, com destaque visual dos problemas); exploração (preços, câmbio, sazonalidade e correlações, com exportação do dataset em CSV); e previsão (previsão atual com faixa de incerteza, comparação entre previsto e real, desempenho e descrição do modelo). O painel foi publicado na nuvem e conecta-se ao banco com um usuário somente leitura."),
  campo("Métodos, ferramentas e recursos", "Streamlit, Plotly e Streamlit Community Cloud."),
  campo("Resultados ou evidências", "painel publicado; as Figuras 2 a 8 foram capturadas dele."),
  campo("Pendências", "nenhuma."),

  // 4 Resultados parciais ---------------------------------------------------------------------
  H1("4 Resultados parciais"),
  P("O principal resultado alcançado é um **conjunto de dados diário, consistente e auditável**, mantido automaticamente desde 27/09/2026 e com histórico desde 2004 (Tabela 1). Cada valor armazenado pode ser rastreado até o conteúdo bruto recebido da fonte, e reexecuções do pipeline não produzem duplicidades."),
  tituloTabela("Tabela", "Séries armazenadas no banco de dados (até 23/10/2026)"),
  tabela(
    ["Série", "Fonte", "Início do histórico", "Observações"],
    [
      ["Soja – Paranaguá/PR (R$/saca 60 kg)", "CEPEA/ESALQ", "13/03/2006", "5.141"],
      ["Milho – Campinas/SP (R$/saca 60 kg)", "CEPEA/ESALQ", "02/08/2004", "5.537"],
      ["Dólar PTAX (compra e venda)", "Banco Central", "02/01/2004", "5.728 cada"],
      ["Clima: 7 variáveis × 3 regiões", "NASA POWER", "01/01/2004", "≈ 8.328 por série (174.888)"],
      ["Total", "3 fontes, 25 séries", "—", "197.022"],
    ],
    [3300, 1900, 1900, 1972],
  ),
  fonte(),
  P("Na **operação**, o pipeline completou 28 de 28 execuções automáticas, sem intervenção manual. Nenhum valor foi corrigido retroativamente pelas fontes no período (zero revisões). Na **qualidade**, as checagens revelaram problemas que passariam despercebidos em uma coleta simples: (i) o preço da soja em reais permaneceu congelado em R$ 61,17 por 82 dias úteis, entre 29/09/2014 e 26/01/2015, enquanto o preço em dólares da mesma planilha variava; (ii) a velocidade do vento da NASA em Sorriso/MT apresenta mediana de 0,08 m/s, valor fisicamente improvável e diferente das demais regiões; (iii) a NASA não publicou a radiação solar de 07/09/2026 nas três regiões. Os saltos de preço sinalizados correspondem a eventos reais de mercado (crise de 2008, maio de 2017, seca nos EUA em 2012), o que confirmou a decisão de que as checagens apenas alertam, sem apagar dados."),
  P("No **experimento de validação** (Tabela 2), o XGBoost errou de 6% a 8% menos que a previsão ingênua para o **milho** e venceu em todos os oito anos de teste no horizonte de um pregão, acertando a direção da variação em cerca de 64% dos casos. Para a **soja**, o modelo ficou praticamente empatado com a previsão ingênua. A diferença tem explicação econômica: o milho de Campinas, mercado mais doméstico, apresenta inércia nas variações diárias (autocorrelação de +0,34), que o modelo aprendeu; já a soja de Paranaguá, preço de exportação formado pela bolsa de Chicago e pelo câmbio, comporta-se quase como um passeio aleatório (autocorrelação de +0,11). A previsão sazonal foi cerca de 45% pior que a ingênua em todos os casos."),
  tituloTabela("Tabela", "Desempenho no teste walk-forward de 2019 a 2026"),
  tabela(
    ["Produto e horizonte", "Erro médio XGBoost (R$)", "Erro médio ingênuo (R$)", "XGBoost ÷ ingênuo", "Anos em que venceu", "Acerto de direção"],
    [
      ["Soja, 1 pregão", "1,047", "1,033", "1,014", "2 de 8", "52,5%"],
      ["Soja, 5 pregões", "2,744", "2,617", "1,048", "1 de 8", "53,1%"],
      ["Milho, 1 pregão", "0,344", "0,366", "0,939", "8 de 8", "63,3%"],
      ["Milho, 5 pregões", "1,183", "1,288", "0,919", "5 de 8", "64,7%"],
    ],
    [1912, 1500, 1500, 1400, 1380, 1380],
  ),
  fonte("Fonte: elaboração própria (2026). Execução de 24/10/2026, com dados até 23/10/2026; erro médio = erro absoluto médio (MAE). Valores menores que 1 na coluna \"XGBoost ÷ ingênuo\" indicam vantagem do modelo."),
  P("Desde 14/10/2026, o modelo é retreinado e gera uma previsão nova a cada dia. Essas previsões são avaliadas contra o preço que de fato ocorre, ou seja, **fora da amostra**, sem qualquer conhecimento do futuro (Tabela 3). Até 23/10/2026, 18 previsões puderam ser conferidas; o preço real ficou dentro da faixa de 80% em 17 delas, e o erro do XGBoost foi menor que o da previsão ingênua nos quatro casos. Por se tratar de poucas observações, esses números ainda não permitem conclusões estatísticas, mas indicam que o processo de previsão diária funciona de ponta a ponta."),
  tituloTabela("Tabela", "Previsões diárias conferidas com o preço real (14/10 a 23/10/2026)"),
  tabela(
    ["Produto e horizonte", "Previsões conferidas", "Real dentro da faixa de 80%", "Erro médio XGBoost (R$)", "Erro médio ingênuo (R$)"],
    [
      ["Soja, 1 pregão", "6", "6", "0,32", "0,53"],
      ["Soja, 5 pregões", "3", "3", "1,70", "2,38"],
      ["Milho, 1 pregão", "6", "5", "0,20", "0,21"],
      ["Milho, 5 pregões", "3", "3", "0,26", "0,76"],
    ],
    [2072, 1700, 1800, 1750, 1750],
  ),
  fonte(),
  P("Em relação aos objetivos específicos, as fontes foram mapeadas e avaliadas, o modelo de dados foi definido e o pipeline ETL opera de forma automática e contínua, com checagens de qualidade (objetivos 1 a 4). O experimento confirmou a aptidão preditiva do dataset, sem vazamento temporal e com vantagem sobre a referência ingênua onde há sinal nos dados (objetivo 5). O dataset está disponível em banco de dados consultável e pode ser exportado em CSV (objetivo 6); a documentação final e os testes de robustez com banco estão em andamento."),

  H2("4.1 Evidências do trabalho desenvolvido"),
  new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: espaco, children: [
    ...runs("As figuras a seguir foram capturadas do painel de acompanhamento, que lê os dados diretamente do banco. O painel está disponível em ", corpo),
    link("pipeline-agro-tcc.streamlit.app", "https://pipeline-agro-tcc.streamlit.app/"),
    ...runs(", e o código-fonte completo, em ", corpo),
    link("github.com/pedrofamaral/Automacao_Coleta_Agro", "https://github.com/pedrofamaral/Automacao_Coleta_Agro"),
    ...runs(".", corpo),
  ] }),
  ...figura("docs/relatorio/prints/02_operacao.png", "Painel: operação do pipeline, com as execuções diárias", 560),
  ...figura("docs/relatorio/prints/03_qualidade_checagens.png", "Painel: resultado das checagens de qualidade do último lote", 560),
  ...figura("docs/relatorio/prints/04_qualidade_inspetor_soja.png", "Painel: série da soja com os trechos de valor repetido (em amarelo), saltos e dias faltantes destacados", 600),
  ...figura("docs/relatorio/prints/05_exploracao_indice.png", "Painel: evolução comparada de soja, milho, dólar e soja em dólares (índice, início do período = 100)", 600),
  ...figura("docs/experimento/fig_mae_relativo_por_ano.png", "Erro do XGBoost e da previsão sazonal em relação à previsão ingênua, por ano de teste (abaixo de 1 indica vantagem sobre o ingênuo)", 600),
  ...figura("docs/relatorio/prints/07_previsao_atual.png", "Painel: previsão atual da soja com faixa de 80% e comparação entre previsto e real", 560),
  ...figura("docs/relatorio/prints/10_previsao_historico.png", "Painel: previsões diárias conferidas com o preço real", 600),

  // 5 Dificuldades ----------------------------------------------------------------------------
  H1("5 Dificuldades, ajustes e aprendizados"),
  P("**Histórico indisponível na biblioteca de coleta.** A agrobr retorna apenas 15 dias úteis do CEPEA. Localizou-se a planilha histórica oficial, que é baixada automaticamente, e adotou-se um coletor híbrido. Aprendizado: uma biblioteca de acesso não substitui a persistência própria dos dados."),
  P("**Arquivo da fonte com estrutura corrompida.** A planilha do CEPEA possui cabeçalho de arquivo inválido, o que impede a leitura convencional. A leitura passou a usar uma opção tolerante a esse defeito, coberta por teste com o arquivo real."),
  P("**Bloqueio de acesso a partir da nuvem.** O site do CEPEA bloqueia servidores de datacenter, como os do GitHub Actions. A agrobr recorre a um espelho público dos indicadores, e o pipeline passou a registrar a proveniência de cada coleta, o que permitiu verificar que os valores coincidem com os da planilha oficial."),
  P("**Infraestrutura local indisponível.** A virtualização desabilitada no computador impediu o uso do Docker. A mudança para banco gerenciado e execução na nuvem acabou fortalecendo o projeto, pois garantiu a coleta contínua mesmo com o computador desligado."),
  P("**Defeitos nas próprias fontes.** Dados congelados, valores fisicamente improváveis, dias não publicados e uma data duplicada na PTAX exigiram regras de validação e de qualidade calibradas com dados reais. Um exemplo de calibração: sem um piso de volatilidade, a regra de saltos gerava 160 alarmes falsos na soja; com o piso, restaram 9, todos eventos reais."),
  P("**Lacunas não recuperadas.** A própria checagem de completude revelou que a janela de reconsulta não alcançava lacunas no meio da série. A janela da NASA foi ampliada para 30 dias, o que permite recuperar automaticamente dados publicados com atraso."),
  P("**Vazamento de informação no aprendizado de máquina.** Em séries temporais, é fácil treinar o modelo com informação do futuro sem perceber. Adotou-se a validação walk-forward e testes automatizados que verificam a ausência de vazamento, e iniciou-se o estudo da validação cruzada temporal."),
  P("**Segurança e publicação.** Por padrão, as tabelas do Supabase ficam expostas na API pública. Foram configuradas regras de segurança em nível de linha e um usuário somente leitura para o painel. Na publicação, dois erros só apareceram no ambiente de nuvem e foram corrigidos e cobertos por teste ou documentação."),
  P("Nenhuma dessas dificuldades comprometeu o cronograma. As etapas de coleta, armazenamento, agendamento e qualidade foram concluídas antes do previsto, o que permitiu antecipar o experimento de validação e desenvolver o painel de acompanhamento."),

  // 6 Cronograma ------------------------------------------------------------------------------
  H1("6 Cronograma atualizado e próximas etapas"),
  tituloTabela("Quadro", "Próximas etapas"),
  tabela(
    ["Próxima atividade", "Período previsto", "Resultado esperado", "Observações"],
    [
      ["Testes de robustez com banco (reprocessamento e falhas simuladas)", "27/10 a 07/11/2026", "Comando de reprocessamento e testes de integração", "Em ambiente isolado do banco de produção"],
      ["Validação cruzada k-fold temporal e ajuste de hiperparâmetros", "03/11 a 17/11/2026", "Erro médio e desvio por fold; parâmetros ajustados comparados aos atuais", "Ajuste apenas com dados de treino"],
      ["Documentação técnica (README e arquitetura)", "10/11 a 21/11/2026", "Documentação completa no repositório", "Inclui licenças e atribuição das fontes"],
      ["Acompanhamento da coleta e das previsões diárias", "Contínuo, até 30/11/2026", "Métricas de operação e avaliação fora da amostra", "Depende da disponibilidade das fontes"],
      ["Relatório Final de Estágio (Atividade 4)", "17/11 a 30/11/2026", "Relatório final entregue no Canvas", "—"],
      ["Ampliação de fontes e preparação da apresentação (Atividade 5)", "Dez/2026 a 01/07/2027", "Novas séries (contratos futuros, estimativas de safra) e apresentação à banca", "Etapa do TCC"],
    ],
    [2500, 1600, 2672, 2300],
  ),
  fonte(),

  // 7 Considerações finais --------------------------------------------------------------------
  H1("7 Considerações finais"),
  P("O projeto encontra-se compatível com os objetivos e adiantado em relação ao cronograma. O pipeline opera de forma automática e contínua desde 27/09/2026, com 28 execuções sem falha, e mantém um conjunto de dados de 25 séries diárias, com histórico desde 2004, validado e auditável. As checagens de qualidade demonstraram valor prático ao identificar defeitos reais nas fontes, e o experimento de validação confirmou que o conjunto de dados permite treinar e avaliar modelos de previsão sem vazamento temporal, com ganho consistente sobre a referência ingênua no caso do milho."),
  P("Para a conclusão do estágio, restam os testes de robustez com banco, a formalização da validação cruzada temporal com ajuste de hiperparâmetros e a documentação técnica final. Os resultados obtidos com a soja indicam o caminho para o TCC: superar a previsão ingênua nesse mercado exigirá informações que o conjunto de dados ainda não possui, como contratos futuros e estimativas de safra. A arquitetura adotada, baseada em catálogo de séries, permite incorporar essas fontes sem alterações estruturais."),

  // 8 Bibliografia ----------------------------------------------------------------------------
  H1("8 Bibliografia"),
  ...[
    "AGROBR. **Repositório do projeto agrobr**. Disponível em: https://github.com/bruno-portfolio/agrobr. Acesso em: 24 out. 2026.",
    "ANPEC. **Método ensemble para previsão do preço e da produção de milho**. 2025. Disponível em: https://www.anpec.org.br/encontro/2025/submissao/files_I/i8-b757e1492679db0e8f3c9b33fbc039e2.pdf. Acesso em: ago. 2026.",
    "B3. **FAQ – B3 for Developers**. Disponível em: https://developers.b3.com.br/faq. Acesso em: ago. 2026.",
    "BANCO CENTRAL DO BRASIL. **Portal de Dados Abertos**: cotações de câmbio PTAX. Brasília: BCB, 2026. Disponível em: https://dadosabertos.bcb.gov.br. Acesso em: 24 out. 2026.",
    "CENTRO DE ESTUDOS AVANÇADOS EM ECONOMIA APLICADA (CEPEA). **Consultas ao banco de dados do site**. Piracicaba: ESALQ/USP. Disponível em: https://cepea.org.br/br/consultas-ao-banco-de-dados-do-site.aspx. Acesso em: ago. 2026.",
    "CENTRO DE ESTUDOS AVANÇADOS EM ECONOMIA APLICADA (CEPEA). **Indicador da soja CEPEA/ESALQ – Paranaguá**. Piracicaba: ESALQ/USP, 2026. Disponível em: https://www.cepea.esalq.usp.br/br/indicador/soja.aspx. Acesso em: 24 out. 2026.",
    "CENTRO DE ESTUDOS AVANÇADOS EM ECONOMIA APLICADA (CEPEA). **Indicador do milho ESALQ/B3**. Piracicaba: ESALQ/USP, 2026. Disponível em: https://www.cepea.esalq.usp.br/br/indicador/milho.aspx. Acesso em: 24 out. 2026.",
    "CHEN, Tianqi; GUESTRIN, Carlos. XGBoost: a scalable tree boosting system. In: ACM SIGKDD INTERNATIONAL CONFERENCE ON KNOWLEDGE DISCOVERY AND DATA MINING, 22., 2016, San Francisco. **Proceedings** [...]. New York: ACM, 2016. p. 785-794.",
    "CHUGANI, Vinod. **A comprehensive guide to k-fold cross validation**. DataCamp, 21 jun. 2024. Disponível em: https://www.datacamp.com/tutorial/k-fold-cross-validation. Acesso em: 24 out. 2026.",
    "COMPANHIA NACIONAL DE ABASTECIMENTO (CONAB). **Preços agropecuários**. Disponível em: https://www.conab.gov.br/info-agro/precos. Acesso em: ago. 2026.",
    "GITHUB. **GitHub Actions documentation**. 2026. Disponível em: https://docs.github.com/actions. Acesso em: 24 out. 2026.",
    "HYNDMAN, Rob J.; ATHANASOPOULOS, George. **Forecasting**: principles and practice. 3. ed. Melbourne: OTexts, 2021. Disponível em: https://otexts.com/fpp3/. Acesso em: 24 out. 2026.",
    "NASA. **POWER Project**: Prediction Of Worldwide Energy Resources. Hampton: NASA Langley Research Center, 2026. Disponível em: https://power.larc.nasa.gov. Acesso em: 24 out. 2026.",
    "REGEN – REVISTA DO PROGRAMA DE PÓS-GRADUAÇÃO EM DIREITO DO IDP. **Previsão de preços de commodities utilizando inteligência artificial**: integração de séries históricas e análise de notícias com redes LSTM. Disponível em: https://www.portaldeperiodicos.idp.edu.br/regen/article/view/9182. Acesso em: ago. 2026.",
    "REVISTA DE GESTÃO E SECRETARIADO (GESEC). **Previsão de preços das commodities agrícolas**: uma revisão bibliométrica sobre modelos. Disponível em: https://ojs.revistagesec.org.br/secretariado/article/view/1380. Acesso em: ago. 2026.",
    "SBAI – SOCIEDADE BRASILEIRA DE AUTOMÁTICA. **Previsão do preço futuro de commodities agrícolas**: um estudo para enriquecer séries temporais. Disponível em: https://www.sba.org.br/open_journal_systems/index.php/sbai/article/view/2860. Acesso em: ago. 2026.",
    "SIGMAE – UNIFAL-MG. **Previsão de preços de commodities agrícolas via algoritmos de aprendizagem de máquina**. Disponível em: https://publicacoes.unifal-mg.edu.br/revistas/index.php/sigmae/article/view/1967. Acesso em: ago. 2026.",
    "STREAMLIT. **Streamlit documentation**. 2026. Disponível em: https://docs.streamlit.io. Acesso em: 24 out. 2026.",
    "SUPABASE. **Supabase documentation**. 2026. Disponível em: https://supabase.com/docs. Acesso em: 24 out. 2026.",
    "THE POSTGRESQL GLOBAL DEVELOPMENT GROUP. **PostgreSQL 17 documentation**. 2026. Disponível em: https://www.postgresql.org/docs/17/. Acesso em: 24 out. 2026.",
  ].map((ref) => new Paragraph({ alignment: AlignmentType.LEFT, spacing: { line: 240, after: 200 }, children: runs(ref, corpo) })),
];

// ---------------------------------------------------------------- documento
const doc = new Document({
  creator: "Pedro Henrique Franco Moreira Amaral",
  title: "Relatório Preliminar de Estágio Obrigatório",
  styles: {
    default: { document: { run: { font: FONTE, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 30, bold: true, font: FONTE, color: "000000" },
        paragraph: { spacing: { before: 360, after: 200 }, outlineLevel: 0, keepNext: true } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 24, bold: true, font: FONTE, color: "000000" },
        paragraph: { spacing: { before: 240, after: 120 }, outlineLevel: 1, keepNext: true } },
    ],
  },
  numbering: {
    config: [{ reference: "marcadores", levels: [
      { level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
    ] }],
  },
  sections: [
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1701, bottom: 1134, left: 1701, right: 1134 } } },
      children: capa,
    },
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1701, bottom: 1134, left: 1701, right: 1134 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        children: [new TextRun({ text: "Relatório Preliminar de Estágio Obrigatório", font: FONTE, size: 18, color: CINZA })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: ["Página ", PageNumber.CURRENT], font: FONTE, size: 18, color: CINZA })] })] }) },
      children: conteudo,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(saida, buf);
  console.log(`gerado: ${saida} (${nFig} figuras, ${nTab} tabelas, ${nQuadro} quadros)`);
});
