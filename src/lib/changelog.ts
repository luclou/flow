/**
 * The Flow changelog — the single source of truth for the /changelog page and
 * for the version shown in the account menu.
 *
 * WORKFLOW: every change shipped to the app gets an entry here, in the same
 * commit/deploy as the change itself. Entries are user-facing pt-PT prose: say
 * what changed *for the person using it*, not how it was implemented.
 *
 * VERSIONING: one release per deploy, newest first, and the number follows the
 * weight of what went out:
 *   major — changes how the app is used (nothing yet)
 *   minor — brings something that did not exist before (a `novo` entry)
 *   patch — fixes and polish only (`correção`, `melhoria`, `bastidores`)
 * Work that a user could never notice (docs, tooling) ships without a release.
 */

export type ChangeKind = "novo" | "melhoria" | "correção" | "bastidores";

export interface ChangeEntry {
  kind: ChangeKind;
  title: string;
  body: string;
}

export interface Release {
  /** Semantic-ish version — see the rule above. */
  version: string;
  /** ISO date, yyyy-mm-dd — the day it went live. */
  date: string;
  entries: ChangeEntry[];
}

export const KIND_META: Record<ChangeKind, { label: string; cssVar: string }> = {
  novo: { label: "Novo", cssVar: "--kind-novo" },
  melhoria: { label: "Melhoria", cssVar: "--kind-melhoria" },
  "correção": { label: "Correção", cssVar: "--kind-correcao" },
  bastidores: { label: "Bastidores", cssVar: "--kind-bastidores" },
};

/** Fixed order — the colour of a kind never changes, and never cycles. */
export const KIND_ORDER: ChangeKind[] = ["novo", "melhoria", "correção", "bastidores"];

export const RELEASES: Release[] = [
  {
    version: "1.61.1",
    date: "2026-12-30",
    entries: [
      {
        kind: "melhoria",
        title: "O temporizador tem agora um endereço próprio",
        body: "O 2e Timer saiu da Flow e passou a viver em luclou.github.io/2e-timer. O botão da barra lateral abre-o lá, e o endereço antigo, /2et, reencaminha. Quem o tinha instalado como aplicação deve instalá-lo outra vez a partir do endereço novo.",
      },
    ],
  },
  {
    version: "1.61.0",
    date: "2026-12-30",
    entries: [
      {
        kind: "novo",
        title: "Principal, Backlog e Um dia/Talvez são projetos como os outros",
        body: "Saíram do topo da barra lateral e estão agora em Projetos, com as mesmas tarefas e colunas. Já se podem eliminar, e não voltam a aparecer sozinhos. As contas novas começam sem projetos. Os endereços antigos continuam a ir dar ao sítio certo.",
      },
    ],
  },
  {
    version: "1.60.2",
    date: "2026-12-28",
    entries: [
      {
        kind: "correção",
        title: "As tentativas de entrada contam por pessoa",
        body: "Quem errava a palavra-passe muitas vezes podia impedir toda a gente de entrar durante um quarto de hora. Agora só fica à espera quem errou.",
      },
      {
        kind: "bastidores",
        title: "Segurança revista",
        body: "O browser passa a recusar qualquer código que não seja da Flow, os ficheiros internos do servidor deixam de estar acessíveis, e as bibliotecas com falhas conhecidas foram atualizadas.",
      },
    ],
  },
  {
    version: "1.60.1",
    date: "2026-12-21",
    entries: [
      {
        kind: "melhoria",
        title: "A exportação para Markdown leva só o que está por fazer",
        body: "Exportar um espaço para Markdown deixa de incluir as tarefas e subtarefas já concluídas: o ficheiro fica só com o trabalho em aberto, pela ordem do quadro. O resumo no topo diz quantas tarefas e subtarefas estão por fazer.",
      },
    ],
  },
  {
    version: "1.60.0",
    date: "2026-12-15",
    entries: [
      {
        kind: "novo",
        title: "O Hoje mostra também o que ficou para trás",
        body: "O Hoje passou a ter duas zonas: em cima as tarefas com data de hoje, e por baixo «Atrasadas» — as que ainda estão por fazer e cuja data planeada ou prazo já passou. As concluídas de hoje ficam na dobra «Concluídas», como nas outras listas.",
      },
      {
        kind: "melhoria",
        title: "Sai o planeamento do dia",
        body: "Deixam de existir o ecrã «Planear o dia», os blocos (manhã, tarde…) e a página «Blocos», a distinção entre plano e extra, o resumo do dia no cabeçalho e a celebração do passo do dia. Para pôr uma tarefa no dia basta dar-lhe a data de hoje. Quem tiver o endereço antigo do planeamento ou dos blocos vai dar ao Hoje.",
      },
    ],
  },
  {
    version: "1.59.1",
    date: "2026-12-15",
    entries: [
      {
        kind: "melhoria",
        title: "Subtarefas à vista, uma por linha",
        body: "No quadro e na lista, cada tarefa mostra agora todas as subtarefas por fazer, uma por linha com o seu círculo para as concluir, em vez de só o passo atual. As concluídas saem da lista, e um pequeno contador ao lado da data diz quantas já estão feitas.",
      },
      {
        kind: "melhoria",
        title: "Qualquer tarefa pode ter subtarefas",
        body: "Deixou de haver tarefas «Simples» e «Com subtarefas»: o painel de qualquer tarefa tem a zona das subtarefas, e o tipo saiu das propriedades e dos filtros. Com isso saem também o «Ainda sem subtarefas» e a caixa «E agora?» quando os passos acabam — uma tarefa com as subtarefas todas feitas mostra só o contador, e conclui-se no seu círculo.",
      },
      {
        kind: "melhoria",
        title: "Sai o «Dentro de»",
        body: "O painel da tarefa deixou de ter a propriedade «Dentro de», que punha uma tarefa dentro de outra como subtarefa — e, com ela, o «tem subtarefas» que aparecia no lugar dela. As subtarefas criam-se na zona das subtarefas da própria tarefa.",
      },
    ],
  },
  {
    version: "1.59.0",
    date: "2026-11-23",
    entries: [
      {
        kind: "novo",
        title: "Repor a palavra-passe",
        body: "No ecrã de entrada, «Esqueci-me da palavra-passe» envia um link por email para escolher uma nova. O link serve uma vez e vale durante 1 hora. Nas Definições, um cartão novo deixa mudar a palavra-passe sabendo a atual. E no painel de administração, o ícone da chave ao lado de cada pessoa gera um link para lhe passar quando ela se esquece da palavra-passe.",
      },
      {
        kind: "melhoria",
        title: "Mudar a palavra-passe termina as outras sessões",
        body: "Quando a palavra-passe muda, por qualquer destes caminhos, as sessões abertas noutros dispositivos terminam e esses dispositivos voltam ao ecrã de entrada. Os espaços cifrados não são afetados: a frase-chave deles é outra e continua a mesma.",
      },
    ],
  },
  {
    version: "1.58.2",
    date: "2026-11-03",
    entries: [
      {
        kind: "melhoria",
        title: "O planeamento volta a ser só a atribuição aos blocos",
        body: "Saiu o primeiro passo do planeamento, em que cada tarefa que tinha ficado para trás aparecia sozinha a pedir uma nova data. Agora o ecrã abre logo na atribuição das tarefas aos blocos. O que ficou para trás — com a data planeada ou o prazo já passados — aparece nas candidatas, à esquerda, no primeiro grupo, junto do que é para o dia.",
      },
    ],
  },
  {
    version: "1.58.1",
    date: "2026-11-01",
    entries: [
      {
        kind: "correção",
        title: "«Copiar link» também na lista",
        body: "Numa lista, a tarefa abre-se na própria linha e não na janela, e por isso o «Copiar link» não aparecia. Está agora ao lado de «Eliminar», no fundo da tarefa aberta.",
      },
    ],
  },
  {
    version: "1.58.0",
    date: "2026-10-30",
    entries: [
      {
        kind: "novo",
        title: "Cada tarefa tem o seu link",
        body: "Ao abrir uma tarefa, «Copiar link» (por cima de «Eliminar tarefa») copia um endereço que leva direto a ela, já aberta — para colar num email, numa nota ou noutra tarefa. O link continua a funcionar se a tarefa mudar de espaço. Só abre na tua conta: quem o receber sem ter sessão iniciada vê o ecrã de entrada.",
      },
      {
        kind: "melhoria",
        title: "Os links do calendário abrem a tarefa",
        body: "No Outlook, no Google Calendar ou no iPhone, o link de cada evento passou a abrir a tarefa em si, e não só o espaço onde ela estava — e continua certo depois de a mudares de espaço.",
      },
    ],
  },
  {
    version: "1.57.0",
    date: "2026-10-21",
    entries: [
      {
        kind: "novo",
        title: "As tarefas planeadas no Outlook (ou noutro calendário)",
        body: "Nas Definições há agora um link de calendário para colar no Outlook (Adicionar calendário → Subscrever a partir da Web), no Google Calendar ou no iPhone. As tarefas planeadas aparecem lá como eventos de dia inteiro, marcados como livres para não ocuparem a agenda, e cada uma traz o espaço onde está e um link que a abre na Flow. Os prazos podem entrar também, como «Prazo: …». É só para ver: mudar a data continua a ser aqui, e o Outlook decide quando volta a ler o calendário — costuma ser de poucas em poucas horas. As tarefas dos espaços cifrados ficam de fora. Quem tiver o link vê os títulos; se o partilhares sem querer, «Gerar novo link» desliga o antigo.",
      },
    ],
  },
  {
    version: "1.56.0",
    date: "2026-10-20",
    entries: [
      {
        kind: "melhoria",
        title: "Listas mais leves, como uma folha",
        body: "As tarefas deixaram de ser cartões empilhados e passaram a linhas de uma folha, separadas por um fio: a mesma lista ocupa cerca de metade da altura e lê-se de relance. A data, o prazo e a referência vêm logo por baixo do título, em vez de na ponta direita da linha. Ao passar o rato aparecem dois atalhos — planear e «Uma coisa só» —, e clicar continua a abrir a tarefa. O título da página está agora em grande, por cima da lista, com «Filtros» e «Ordenar» discretos ao lado; no Hoje, a data por extenso vem por baixo do título. A barra lateral ganhou um fundo próprio, a área de trabalho ficou branca, e a pesquisa no topo passou a um botão simples. As datas planeadas que já passaram deixaram de aparecer a vermelho: passar o dia não é uma falha. O que pede atenção a sério é o prazo, que mantém o seu tom.",
      },
    ],
  },
  {
    version: "1.55.0",
    date: "2026-10-20",
    entries: [
      {
        kind: "melhoria",
        title: "Abre mais depressa, e sem rede",
        body: "A casca da Flow (o código e o aspeto, não as tarefas) fica guardada no browser: abre-se sem esperar pelo servidor, e mesmo sem rede entra-se na app — com a barra a dizer que não há ligação — em vez de cair no ecrã de entrada. Quando há uma versão nova, aparece um aviso «Há uma versão nova da Flow — Recarregar», em vez de a página mudar sozinha a meio do que se está a fazer. O calendário, a roda, os objetivos, os blocos e as definições passaram a ficheiros à parte que só se descarregam quando se abrem, e as bibliotecas ficam num ficheiro que um deploy não obriga a descarregar outra vez.",
      },
      {
        kind: "correção",
        title: "Uma tarefa criada com a rede a falhar já não fica duplicada",
        body: "Criar uma tarefa, um comentário ou outra coisa qualquer com a rede a piscar tenta agora outra vez sozinho, umas duas vezes. E se a primeira tentativa afinal tinha chegado, o servidor reconhece a repetição e não cria uma segunda cópia.",
      },
    ],
  },
  {
    version: "1.54.0",
    date: "2026-10-19",
    entries: [
      {
        kind: "melhoria",
        title: "Calendário mais leve e a aproveitar o ecrã",
        body: "O mês ocupa agora a altura toda, e cada dia mostra as tarefas que lá cabem — umas três num portátil, o dobro num monitor grande —, em vez de três sempre e um «+N» com o resto. As tarefas planeadas passam a linhas baixas sem moldura (os prazos mantêm o fundo âmbar, que é o que deve saltar), os títulos leem-se mais longos e o mês fica mais calmo. O número do dia foi para o canto e, clicado, abre a semana desse dia. Na semana, cada título ocupa no máximo duas linhas e a «Entrada» já não se repete em cada cartão. Os dias que já passaram ficam com um fundo um pouco mais apagado, para o hoje se encontrar depressa, e «Concluídas» passa a um botão à parte. No telemóvel, os controlos cabem numa fila (o «Mostrar» guarda as opções de planeadas, prazos e concluídas) e a agenda começa hoje, com os dias anteriores dobrados.",
      },
    ],
  },
  {
    version: "1.53.0",
    date: "2026-10-19",
    entries: [
      {
        kind: "novo",
        title: "Calendário: arrastar para outro dia, e vista de semana",
        body: "No calendário, uma tarefa planeada arrasta-se para outro dia para lhe mudar a data — fica com a data nova e sai do plano e do bloco do dia antigo (nada entra num plano sem passar pelo planeamento), com «Desfazer» no aviso. Os prazos não se arrastam: são datas de fora, mudam-se no detalhe. E há agora a vista de semana, ao lado da do mês: sete colunas altas, todas as tarefas de cada dia com o espaço ao lado, e as setas a andar de semana em semana. A vista escolhida fica lembrada. No telemóvel, as duas são uma agenda.",
      },
    ],
  },
  {
    version: "1.52.0",
    date: "2026-10-19",
    entries: [
      {
        kind: "novo",
        title: "Calendário",
        body: "Um ecrã novo, na barra lateral a seguir ao Hoje, com as datas das tarefas num mês: as datas planeadas (com o círculo da prioridade) e os prazos (com o ícone do prazo, a âmbar quando estão perto ou já passaram). Uma tarefa com as duas aparece nos dois dias. Cada dia mostra três e um «+N» abre o dia inteiro; clicar numa tarefa abre o detalhe, onde se muda a data. Dá para ver só as planeadas, só os prazos, incluir as concluídas (escondidas por omissão) e usar os filtros de sempre. No telemóvel, o mês passa a uma agenda só com os dias que têm alguma coisa.",
      },
    ],
  },
  {
    version: "1.51.0",
    date: "2026-10-18",
    entries: [
      {
        kind: "novo",
        title: "Ordem dos blocos, e vários blocos para a mesma secção",
        body: "Em Blocos, cada bloco tem uma pega ⋮⋮ para o arrastar e mudar a ordem — a mesma que o Hoje mostra e que o planeamento usa. E uma secção pode agora estar em mais do que um bloco (por exemplo, «Focar» em Trabalho Focado 1 e 2): no planeamento, o «+» enche-os pela ordem — quando o primeiro está cheio, as tarefas seguintes vão para o seguinte da mesma secção. Com todos cheios, vão para o último deles, que fica a âmbar «a abarrotar». A âncora segue a mesma regra.",
      },
    ],
  },
  {
    version: "1.50.2",
    date: "2026-10-16",
    entries: [
      {
        kind: "correção",
        title: "Mudar uma tarefa de espaço na lista já não a faz desaparecer",
        body: "Numa lista, o detalhe de uma tarefa abre-se na própria linha — e mudar a tarefa para outro espaço tirava-a da lista, levando o detalhe com ela a meio da edição. Agora, quando a tarefa sai da lista, o detalhe continua aberto numa janela por cima, já no espaço novo, até o fechares — como acontecia no quadro.",
      },
    ],
  },
  {
    version: "1.50.1",
    date: "2026-10-15",
    entries: [
      {
        kind: "melhoria",
        title: "A âncora vive no seu bloco",
        body: "A âncora deixa de ter um cartão à parte no topo — onde aparecia em duplicado, porque também estava no bloco. No planeamento e no Hoje, é a própria linha da tarefa, no seu bloco, que leva o destaque âmbar e a pergunta «O que tem mesmo de acontecer hoje?»; no planeamento o «Trocar» está nessa linha. A âncora fica à cabeça do seu bloco, e no Hoje o bloco dela abre-se sozinho, para nunca ficar escondida. Enquanto não há âncora escolhida, o lugar vazio com «Escolher» continua no topo do plano. Corrigido também: tirar do plano uma âncora que já vinha escolhida fazia o planeamento propor logo outra.",
      },
    ],
  },
  {
    version: "1.50.0",
    date: "2026-10-15",
    entries: [
      {
        kind: "novo",
        title: "Cada bloco sabe que secção recebe",
        body: "Em Blocos, cada bloco pode ficar associado a uma secção de um espaço — por exemplo, «Trabalho Focado 1» recebe «Principal / Focar». Uma secção só pode estar num bloco. No planeamento, o «+» de cada candidata deixa de abrir um menu: um clique põe a tarefa logo no bloco da sua secção, ou em «Sem bloco» se nenhum a recebe, e um aviso diz para onde foi, com «Desfazer». A âncora proposta segue a mesma regra. Arrastar para outro bloco continua a funcionar como antes, e o cabeçalho de cada bloco diz que secção recebe.",
      },
    ],
  },
  {
    version: "1.49.5",
    date: "2026-10-15",
    entries: [
      {
        kind: "correção",
        title: "A âncora volta a ser proposta todos os dias",
        body: "Tirar a âncora do plano ficava lembrado no browser como «não propor mais neste dia» — e uma limpeza feita na véspera, no separador «Amanhã», chegava para o dia seguinte começar sem âncora. Agora, sempre que o dia não tem âncora, o planeamento propõe a primeira da lista. Tirá-la deixa o lugar vazio enquanto se planeia; na visita seguinte é proposta outra vez.",
      },
    ],
  },
  {
    version: "1.49.4",
    date: "2026-10-14",
    entries: [
      {
        kind: "melhoria",
        title: "A âncora mostra o próximo passo",
        body: "Numa âncora com subtarefas vale a mesma regra das candidatas e do plano: o que se protege no dia é o próximo passo. No planeamento ele aparece por baixo do título; no topo do Hoje tem o seu próprio círculo, que fecha o passo e não a tarefa toda. Dado o passo, fica à vista riscado e a âncora diz «feita», como as linhas dos blocos.",
      },
    ],
  },
  {
    version: "1.49.3",
    date: "2026-10-14",
    entries: [
      {
        kind: "correção",
        title: "Tirar do plano já não apaga a data",
        body: "Uma tarefa que já vinha no plano (de antes de abrires o planeamento) e era tirada dele perdia a data, e em vez de ir para «Para hoje» ia parar às restantes, sem nada que dissesse que era para hoje. Agora volta às candidatas com a data que tinha — só fora do plano —, no grupo «Para hoje».",
      },
    ],
  },
  {
    version: "1.49.2",
    date: "2026-10-14",
    entries: [
      {
        kind: "melhoria",
        title: "O que é para hoje fica à cabeça das candidatas, e não em «Sem bloco»",
        body: "Decidir «Hoje» (ou «Amanhã», «Próxima semana») na pilha do que ficou para trás marca a data, mas já não põe a tarefa no plano: ela fica à esquerda, para ser arrumada num bloco por ti. As candidatas passam a ter dois grupos, cada um com a ordenação de sempre — primeiro «Para hoje» (prazo vencido ou de hoje, ou planeadas para hoje), depois «As restantes».",
      },
    ],
  },
  {
    version: "1.49.1",
    date: "2026-10-14",
    entries: [
      {
        kind: "correção",
        title: "Os blocos do plano voltam a ver-se todos",
        body: "No planeamento, a coluna do plano ficava presa ao topo do ecrã e, com a âncora por cima, passou a ser mais alta do que ele: os blocos de baixo nunca chegavam a aparecer. Agora, no computador, as candidatas e o plano rolam cada um por si — e arrastar de uma coluna para a outra continua a funcionar.",
      },
    ],
  },
  {
    version: "1.49.0",
    date: "2026-10-14",
    entries: [
      {
        kind: "novo",
        title: "A âncora do dia",
        body: "No topo do plano há agora um só lugar: «O que tem mesmo de acontecer hoje?». Vem já preenchido com a primeira tarefa da lista — a mais urgente — e entra no plano; troca-se com «Trocar», que abre a mesma lista para escolher outra. Se o dia correr mal, essa foi pelo menos protegida. A âncora aparece também em destaque no topo do Hoje, e marcada com ⚓ no seu bloco.",
      },
      {
        kind: "melhoria",
        title: "Candidatas numa lista só, pela ordem do que pesa",
        body: "No planeamento, as candidatas deixam de estar em grupos e em duas colunas: são uma lista única, por esta ordem — prazo vencido ou de hoje; planeadas para hoje; prazo mais próximo; prioridade mais alta; o que é mais teu (Executo, depois Decido com outros, Delego, Acompanho); e a mais antiga. Cada cartão diz agora o espaço e a secção de onde vem. O que está no Um dia/Talvez fica no fim, e uma tarefa criada a meio do planeamento aparece no topo.",
      },
    ],
  },
  {
    version: "1.48.0",
    date: "2026-10-14",
    entries: [
      {
        kind: "novo",
        title: "Planear começa pelo que ficou para trás",
        body: "Antes de escolher o que entra nos blocos, o planeamento mostra primeiro as tarefas que ficaram para trás — com a data planeada já passada, ou com o prazo passado e sem dia marcado — uma de cada vez, com um contador («3 de 7»). Para cada uma, uma de quatro respostas: «Hoje» (entra no plano de hoje), «Outro dia» (amanhã, a próxima segunda-feira ou sem data — sem calendário, para não reabrir a decisão), «Largar» (vai para o Um dia/Talvez, sem data, e nada se apaga) e «Já está feita», que aparece em destaque quando os passos estão todos dados. Há atalhos de teclado (1 a 4) e, no telemóvel, deslizar o cartão: para a direita é hoje, para a esquerda é largar. Todas as decisões se desfazem pelo aviso do fundo. Só com a pilha vazia se passa à atribuição aos blocos; sem nada para trás, este passo nem aparece.",
      },
      {
        kind: "melhoria",
        title: "O aviso «planeada para depois do prazo» só antes do prazo",
        body: "No detalhe, o aviso aparece enquanto o prazo ainda está para vir — que é quando ainda dá para mudar o plano. Com o prazo já passado, planear para outro dia é uma decisão consciente (é o que o primeiro passo do planeamento pede), e o aviso só repetia o que a data a âmbar já diz.",
      },
    ],
  },
  {
    version: "1.47.0",
    date: "2026-10-13",
    entries: [
      {
        kind: "novo",
        title: "«Um dia/Talvez» passa a fazer parte da aplicação",
        body: "Como o Principal e o Backlog, o «Um dia/Talvez» sai dos projetos e passa para o grupo de cima da barra lateral, com endereço próprio (/um-dia), e já não pode ser eliminado por engano. A lista que já tinhas foi adoptada tal como estava, com as mesmas tarefas. No planeamento do dia aparece em último lugar e fechada: o que lá está não é para agora, mas está à mão se um dia for.",
      },
    ],
  },
  {
    version: "1.46.0",
    date: "2026-10-13",
    entries: [
      {
        kind: "novo",
        title: "Data planeada e prazo",
        body: "Uma tarefa passa a ter duas datas. A que já existia chama-se agora «Planeada» — o dia em que contas fazê-la — e continua a mandar no plano do dia, no Hoje e nas atrasadas. A nova, «Prazo», é até quando tem de estar feita, quase sempre uma data que vem de fora. O prazo não planeia nada: aparece nos cartões do quadro, da lista, do Hoje e do planeamento como «prazo amanhã», «prazo em 3 dias», «prazo há 2 dias» — em âmbar quando está perto ou já passou, nunca a vermelho e sempre com a palavra. No detalhe, uma tarefa planeada para depois do prazo tem um aviso. Os filtros ganham o grupo «Prazo» (já passou, próximos 7 dias, sem prazo), o «Ordenar» ganha «Prazo», e a exportação em Markdown escreve as duas datas.",
      },
    ],
  },
  {
    version: "1.45.0",
    date: "2026-10-07",
    entries: [
      {
        kind: "novo",
        title: "Colar uma lista cria uma subtarefa por linha",
        body: "Colar no campo «Adicionar subtarefa» um texto com várias linhas — uma lista copiada de um email, de notas, do Obsidian — cria uma subtarefa por linha, pela mesma ordem. Os marcadores de lista do início («- », «• », «1. », «[ ]») saem, e as linhas em branco são ignoradas. Uma linha só cola como sempre.",
      },
    ],
  },
  {
    version: "1.44.5",
    date: "2026-10-07",
    entries: [
      {
        kind: "melhoria",
        title: "No Hoje, o que já está feito sai do caminho",
        body: "Nos blocos do dia, as tarefas com o trabalho de hoje feito — «Feito por hoje», ou concluídas — ficavam com o mesmo destaque das que ainda estão por fazer, e era preciso ler cada linha para saber onde havia trabalho. Agora aparecem esbatidas, sem a linha da descrição e com o círculo em cinzento em vez da cor da prioridade, como já acontecia no planeamento. Passar-lhes o rato por cima devolve-as inteiras.",
      },
    ],
  },
  {
    version: "1.44.4",
    date: "2026-10-06",
    entries: [
      {
        kind: "correção",
        title: "Apagar uma coluna já não faz aparecer «Sem secção» vazia",
        body: "Ao eliminar uma coluna, as tarefas dela passam para «Sem secção» — incluindo as já concluídas. A coluna aparecia então no quadro com um 0 no título, só para guardar tarefas fechadas. Agora só aparece quando tem alguma coisa por fazer; as concluídas continuam na gaveta «Concluídas», em baixo.",
      },
    ],
  },
  {
    version: "1.44.3",
    date: "2026-10-06",
    entries: [
      {
        kind: "correção",
        title: "Etiquetas iguais em todo o lado",
        body: "Nos cartões com referência, a etiqueta aparecia encostada à direita, cortada a meio («C…») ou só com o ponto: a referência, que só se vê com o rato por cima, ocupava espaço mesmo escondida e empurrava-a. Agora a referência vai para o fim da linha e é ela a encolher. E as etiquetas passam a ter a mesma cara em todos os ecrãs — o ponto da cor e o nome —: a lista deixa as pílulas coloridas (que no telemóvel nem apareciam), e o Hoje e o planeamento, que não as mostravam, passam a mostrá-las. O planeamento ganha também o filtro por etiqueta.",
      },
    ],
  },
  {
    version: "1.44.2",
    date: "2026-10-05",
    entries: [
      {
        kind: "melhoria",
        title: "Página de entrada atualizada",
        body: "A página que se vê antes de entrar ainda descrevia a Flow de agosto. Agora mostra o que ela é hoje: o dia em blocos, o modo «Uma coisa só», os passos um de cada vez, as colunas de espera com follow-up, os objetivos, a roda de responsabilidades e os espaços cifrados.",
      },
    ],
  },
  {
    version: "1.44.1",
    date: "2026-10-03",
    entries: [
      {
        kind: "correção",
        title: "Mudar uma tarefa de espaço leva as subtarefas e os comentários",
        body: "Escolher outro espaço no detalhe mudava só a tarefa: as subtarefas ficavam no espaço antigo e deixavam de aparecer, e num espaço cifrado o título, a descrição e os comentários continuavam cifrados com a chave de onde vieram. Agora vai tudo junto, reescrito para o destino. As subtarefas que tinham ficado para trás voltam a aparecer na sua tarefa. Os espaços cifrados trancados aparecem esbatidos na lista — é preciso abri-los primeiro.",
      },
      {
        kind: "correção",
        title: "Apagar um espaço cifrado sem perder as tarefas",
        body: "Ao eliminar um espaço cifrado com «Mover tarefas para a Entrada», as tarefas chegavam lá ainda cifradas, e sem o espaço não havia chave para as ler. Agora são decifradas pelo caminho, com as subtarefas e os comentários. Se o espaço estiver trancado, a opção não aparece até ser desbloqueado.",
      },
      {
        kind: "correção",
        title: "Subtarefas legíveis no detalhe de um espaço cifrado",
        body: "No detalhe de uma tarefa de um espaço cifrado, as subtarefas apareciam como uma fila de letras e números («enc1:…») em vez do seu nome. Agora são decifradas, como já acontecia no quadro e no modo «Uma coisa só».",
      },
      {
        kind: "correção",
        title: "Apagar uma tarefa leva os comentários das subtarefas",
        body: "Os comentários escritos nas subtarefas ficavam guardados para sempre depois de a tarefa ser apagada, sem nenhum ecrã que os mostrasse. Agora saem com ela, tal como as ligações das subtarefas.",
      },
      {
        kind: "correção",
        title: "Apagar um contacto ou uma etiqueta não deixa rasto",
        body: "Quem fazia ou pediu uma tarefa, ou por quem um objetivo esperava, deixa de estar indicado quando o contacto é apagado, como já acontecia com as áreas. Uma etiqueta apagada sai também das tarefas que a tinham.",
      },
      {
        kind: "bastidores",
        title: "Arrumação",
        body: "Apagar um espaço é agora um só pedido ao servidor, em vez de um por tarefa. Saíram código, ficheiros e dependências que já ninguém usava, e o compilador passou a recusar variáveis e importações esquecidas.",
      },
    ],
  },
  {
    version: "1.44.0",
    date: "2026-10-02",
    entries: [
      {
        kind: "novo",
        title: "Mover uma tarefa para dentro de outra",
        body: "Para as tarefas que nascem soltas mas que são, afinal, um passo de algo que já existe: no detalhe, a linha «Dentro de» abre uma pesquisa pelo título, em todos os espaços. Escolhida a tarefa-mãe, esta passa a ser um passo dela — muda para o espaço e a secção da mãe, e a mãe passa a «com subtarefas» se ainda não era. Um aviso no fundo do ecrã diz para onde foi, com «Desfazer», que repõe tudo como estava. Uma tarefa que já tem subtarefas não pode entrar noutra, porque só há um nível de passos. Nos espaços cifrados, o título e a descrição são reescritos para a chave do espaço de destino, e os espaços trancados não aparecem na pesquisa.",
      },
      {
        kind: "novo",
        title: "Uma tarefa movida pode voltar a ser independente",
        body: "As propriedades de uma tarefa posta dentro de outra — data, responsável, etiquetas, prioridade… — nunca se perdem, mas como passo deixam de se ver. Por isso, na lista de subtarefas do detalhe, os passos que eram tarefas mostram um pequeno ↰. Um clique solta-a: volta a ser uma tarefa independente, na Entrada, com tudo como tinha, e um aviso com «Desfazer» deixa pô-la de volta. Os passos criados já como passos não têm o símbolo — não têm de onde ter vindo.",
      },
    ],
  },
  {
    version: "1.43.2",
    date: "2026-10-02",
    entries: [
      {
        kind: "melhoria",
        title: "Filtros também no planeamento",
        body: "O ecrã de planear o dia ganha o mesmo botão «Filtros» das listas, dos quadros e do Hoje, sobre as candidatas: por exemplo, só as de uma área, só as atrasadas, ou só aquelas em que executas. O plano à direita não é filtrado — é o que já escolheste, e escondê-lo enganava a conta.",
      },
      {
        kind: "melhoria",
        title: "O Hoje e o planeamento com o arranjo dos quadros",
        body: "As tarefas do Hoje e as candidatas do planeamento passam a ter a mesma cara dos cartões dos quadros: a primeira linha da descrição por baixo do título, e tudo o que é sobre a tarefa — data, área, referência, «Feito por hoje» — numa linha só, com as iniciais do responsável a fechá-la à direita, em vez de ao lado do título. Os títulos «Candidatas» e «O plano» e o «Despachado» dos blocos deixam as maiúsculas pequenas.",
      },
    ],
  },
  {
    version: "1.43.1",
    date: "2026-10-01",
    entries: [
      {
        kind: "correção",
        title: "Colunas e detalhe com a largura certa",
        body: "Na versão que alargou as colunas dos quadros, elas ficaram largas de mais — mais do que as do Todoist, que era a referência. Voltam a uma largura mais contida, e o detalhe da tarefa estreita também, com o painel das propriedades mais justo. Os valores do painel passam a peso normal, para caberem inteiros sem cortar.",
      },
    ],
  },
  {
    version: "1.43.0",
    date: "2026-10-01",
    entries: [
      {
        kind: "novo",
        title: "«Uma coisa só»",
        body: "No detalhe de uma tarefa há agora o botão «Uma coisa só», que a abre em ecrã inteiro: sem quadro, sem barra lateral, sem as outras tarefas — só ela, a primeira linha da descrição, um relógio a contar o tempo desde que começaste (com pausa) e um botão grande. Numa tarefa com subtarefas aparece o passo de agora, em destaque, e «Passo feito» passa ao seguinte; quando não há mais, pergunta «E agora?» ali mesmo. Numa tarefa simples, «Feito!» conclui-a. No fim há um momento de celebração com o tempo que levou. Ao lado, o painel «Detalhes» tem tudo o que o detalhe da tarefa tem — referência, descrição, subtarefas, ligações, comentários, data, responsável… — para consultar e mudar sem sair do foco; esconde-se no botão do topo, e a app lembra-se da escolha. O relógio também aparece no separador do browser. Sai-se com Esc ou «Sair».",
      },
    ],
  },
  {
    version: "1.42.3",
    date: "2026-10-01",
    entries: [
      {
        kind: "melhoria",
        title: "O detalhe da tarefa em duas colunas",
        body: "O detalhe que se abre nos quadros ficou mais largo e passou a duas colunas de ponta a ponta: à esquerda o conteúdo — o título, maior e a quebrar de linha em vez de cortado, a referência, a descrição, as subtarefas, as ligações e os comentários —, à direita as propriedades num painel de fundo próprio, separadas por linhas finas. Um campo por preencher mostra só um «+», em vez de «Atribuir», «Nenhum» ou «Adicionar data». A referência e a descrição deixam de parecer caixas de formulário e leem-se como texto, editável no sítio. No topo aparece onde a tarefa vive (espaço / secção) e duas setas, ↑ e ↓ — também no teclado —, para passar à tarefa anterior ou seguinte da mesma coluna sem fechar o detalhe. O painel que se abre nas listas ganha o mesmo arranjo das propriedades.",
      },
      {
        kind: "correção",
        title: "Fechar um menu já não fecha o detalhe",
        body: "Com um menu de propriedade aberto no detalhe de uma tarefa — responsável, prioridade, área… —, clicar fora dele para desistir fechava o menu e o detalhe inteiro, mesmo clicando dentro do detalhe. Agora esse clique fecha só o menu. Vale para todas as janelas da app.",
      },
    ],
  },
  {
    version: "1.42.2",
    date: "2026-10-01",
    entries: [
      {
        kind: "melhoria",
        title: "Cartões mais calmos",
        body: "A prioridade deixa de pintar a borda dos cartões e fica só no círculo de concluir — dita duas vezes, enchia o quadro de laranja e vermelho e a cor deixava de se ler. As bordas passam a ser todas iguais. As datas e os follow-ups deixam de ser etiquetas em maiúsculas dentro de uma caixa e passam a ícone e texto normal («📅 Ontem», «📅 6 out»): a vermelho só o que já passou, «Hoje» continua cheio a azul, e o resto fica a cinzento. As datas também perdem o zero à esquerda.",
      },
      {
        kind: "melhoria",
        title: "Tudo sobre a tarefa numa linha só",
        body: "Nos quadros, a data, a referência, as ligações, as etiquetas e o responsável passam a viver numa só linha por baixo do título, a cinzento — lê-se como uma frase. As etiquetas deixam de ser caixas em maiúsculas por cima do título e passam a ponto de cor e nome; as iniciais do responsável fecham a linha, à direita. O canto de cima fica só para o menu «⋯», que aparece ao passar o rato e onde está agora «Ligar a outra tarefa». Nas listas e nos quadros, a primeira linha da descrição aparece por baixo do título, para dar contexto sem abrir a tarefa.",
      },
      {
        kind: "melhoria",
        title: "Nomes das colunas legíveis, colunas mais largas",
        body: "Os nomes das secções deixam de estar em maiúsculas pequenas e espaçadas e passam a negrito normal, com o número ao lado a cinzento («Despachar 3»). As colunas dos quadros ficam mais largas, e os títulos compridos quebram em menos linhas.",
      },
    ],
  },
  {
    version: "1.42.1",
    date: "2026-10-01",
    entries: [
      {
        kind: "melhoria",
        title: "Tarefas à espera sem follow-up avisam",
        body: "Numa coluna de espera, uma tarefa sem data de follow-up era a mais fácil de esquecer: nada a trazia de volta. Agora mostra um aviso âmbar, «sem follow-up · marcar», que é também a solução — um clique e escolhes amanhã, daqui a 3 dias ou daqui a uma semana, sem abrir a tarefa (ou «Outra data…», que a abre). Nesse dia a tarefa aparece no Hoje. O título da coluna diz quantas estão nesse caso — «· 4 sem follow-up».",
      },
    ],
  },
  {
    version: "1.42.0",
    date: "2026-10-01",
    entries: [
      {
        kind: "novo",
        title: "«E agora?» quando os passos acabam",
        body: "Uma tarefa com subtarefas que tinha todos os passos dados mostrava «✓ Subtarefas concluídas» — e o visto verde lia-se como «feito», numa tarefa que continuava aberta e ficava semanas no quadro sem ninguém dar por ela. Agora o cartão pergunta «E agora?», a âmbar, com as duas respostas à mão: «Próximo passo» (escreves o passo ali mesmo, sem abrir a tarefa) ou «Concluir». As tarefas simples não perguntam nada.",
      },
      {
        kind: "melhoria",
        title: "O círculo diz se a tarefa tem passos",
        body: "A pontinha azul no canto das tarefas com subtarefas sai. Em troca, o próprio círculo de concluir mostra o tipo: numa tarefa simples é inteiro, como sempre; numa tarefa com subtarefas parte-se num pedaço por passo, e os passos dados enchem-se — 2 de 3 são dois pedaços cheios e um claro. Sem passos ainda, fica pontilhado. É o mesmo em todo o lado: listas, quadros, Hoje e Objetivos. O canto dos cartões fica outra vez só para o responsável, as ligações e o menu.",
      },
      {
        kind: "novo",
        title: "Colunas de espera",
        body: "No menu «…» de uma coluna do quadro há agora «Coluna de espera», para o trabalho que está com outra pessoa. Os cartões dessa coluna encolhem e dizem o que interessa: «à espera de» quem (o responsável da tarefa) e quando fazer follow-up — «follow-up há 12 dias», a âmbar, em vez da data a vermelho, porque uma data passada aqui não é uma falha tua, é a altura de mexer. A coluna ganha uma ampulheta no título. As colunas que já se chamavam «À espera» ou «Em espera» ficaram marcadas sozinhas.",
      },
    ],
  },
  {
    version: "1.41.0",
    date: "2026-10-01",
    entries: [
      {
        kind: "correção",
        title: "A pesquisa leva-te mesmo até à tarefa",
        body: "Escolher um resultado da pesquisa só abria o espaço onde a tarefa vive, e num espaço comprido era preciso procurá-la outra vez. Agora o ecrã rola até ela e acende-a com um anel âmbar que pisca durante uns segundos. Se ela estiver concluída, a gaveta das concluídas abre-se; se um filtro ligado a esconder, os filtros saem. O Principal e o Backlog abrem pelo seu endereço próprio, com a barra lateral a marcar o sítio certo.",
      },
      {
        kind: "correção",
        title: "Os cartões do quadro voltam a alinhar",
        body: "Uma secção com notas tinha o cabeçalho mais alto, e os cartões dessa coluna começavam mais abaixo do que os das outras. Agora, quando alguma secção tem notas, todas as colunas guardam o mesmo espaço para elas, e o primeiro cartão de cada coluna fica à mesma altura. As notas mostram até duas linhas; o texto inteiro aparece ao passar o rato e em «Nome e notas».",
      },
      {
        kind: "novo",
        title: "Filtros novos, e muito mais por onde filtrar",
        body: "O botão «Filtros» das listas, do Hoje e dos quadros abre agora um painel com tudo à vista: grau de responsabilidade (com «Executo» marcado pela mão roxa), área, data (atrasadas, hoje, próximos 7 dias, sem data), prioridade, responsável, etiquetas, objetivo, tipo de tarefa e, nas listas, secção. Cada grupo tem também a opção do que ainda não foi arrumado — «Por classificar», «Sem área», «Sem data». As escolhas acumulam: no mesmo grupo somam (Casa ou Trabalho), entre grupos estreitam (de Casa e em que executo). Os filtros ligados ficam numa fila por baixo do cabeçalho, cada um com um × para o tirar, para nunca ficar um esquecido a esconder tarefas. Mudar de espaço começa sem filtros.",
      },
      {
        kind: "melhoria",
        title: "Uma mão roxa no que depende só de ti",
        body: "As tarefas em que a tua responsabilidade é «Executo» ganham uma pequena mão roxa antes do título, em todos os ecrãs: listas, quadros, Hoje, planeamento, Objetivos, pesquisa e ligações. É o trabalho que mais custa quando fica esquecido — ninguém mais o vai fazer —, e assim vê-se sem abrir a tarefa. Desaparece quando a tarefa fica concluída.",
      },
      {
        kind: "melhoria",
        title: "Na Roda, todas as tarefas são pontos",
        body: "Uma célula com mais de cinco tarefas deixava de mostrar pontos e passava a mostrar um número. Agora mostra sempre todos os pontos, arrumados em fiadas, e quando a célula enche os pontos encolhem para caberem. Uma célula cheia vê-se pelo tamanho da mancha, sem ser preciso ler nada. O mesmo vale para a vista de densidade, que mantém o sombreado por trás dos pontos.",
      },
    ],
  },
  {
    version: "1.40.0",
    date: "2026-09-30",
    entries: [
      {
        kind: "novo",
        title: "Reordenar os blocos no Hoje",
        body: "No ecrã «Hoje», os blocos planeados passam a poder ser arrastados para cima e para baixo pela pega que aparece no cabeçalho (em ecrãs tácteis está sempre visível). A ordem fica guardada e é a mesma que o planeamento e a lista de Blocos seguem. Só se mexem os blocos ainda por fazer: os já concluídos ficam no fim e «Sem bloco» não sai do sítio.",
      },
      {
        kind: "melhoria",
        title: "Mais área para clicar nas tarefas",
        body: "O nome de uma tarefa deixa de se editar com um clique em cima dele. Nas listas, o clique no título abre a tarefa como em qualquer outro ponto do cartão, e o nome edita-se no campo que aparece com o painel aberto; nos quadros, o cartão abre o detalhe e o nome edita-se lá.",
      },
      {
        kind: "melhoria",
        title: "A exportação em Markdown acompanha o que a app já sabe",
        body: "O ficheiro exportado passa a incluir o que foi chegando desde que a exportação nasceu: o objetivo de cada tarefa, o bloco em que está arrumada, as tarefas a que está ligada e os comentários (por baixo das subtarefas, com a data). Nos espaços cifrados os comentários saem decifrados, como os títulos.",
      },
    ],
  },
  {
    version: "1.39.1",
    date: "2026-09-29",
    entries: [
      {
        kind: "melhoria",
        title: "Sem halo dourado nas tarefas de hoje",
        body: "As tarefas com data de hoje deixam de ter o brilho dourado à volta do cartão, na lista e no quadro. Em troca, o chip «Hoje» passa a ter as cores invertidas — fundo azul e letras brancas —, para se distinguir das outras datas.",
      },
    ],
  },
  {
    version: "1.39.0",
    date: "2026-09-29",
    entries: [
      {
        kind: "novo",
        title: "Tarefas simples e tarefas com subtarefas",
        body: "Ao editar uma tarefa, o campo «Tipo» distingue as que se fazem de uma vez (simples) das que são feitas de passos (com subtarefas). Numa tarefa simples a zona das subtarefas não aparece; ao passá-la a «Com subtarefas» aparece o sítio para as juntar. Uma tarefa que já tem subtarefas não pode voltar a simples até elas serem apagadas, para não ficarem escondidas. As tarefas que já existiam ficaram com o tipo certo: com subtarefas, «Com subtarefas»; sem elas, «Simples». As novas nascem simples.",
      },
      {
        kind: "melhoria",
        title: "O próximo passo em destaque nas listas e nos quadros",
        body: "Numa tarefa com subtarefas, a tarefa recua (título e círculo esmaecidos) e a próxima subtarefa por fazer aparece por baixo, ligada por uma linha de árvore, com o seu próprio círculo — dá para a concluir ali mesmo — e o contador ao lado. Quando não sobra nenhuma, volta a ser discreta. As tarefas «com subtarefas» ganham também uma pontinha azul no canto do cartão, sempre no mesmo sítio, e as que ainda não têm nenhuma dizem «Ainda sem subtarefas»: já não se confundem com as simples. O ecrã de planear o dia mantém a linha discreta.",
      },
    ],
  },
  {
    version: "1.38.1",
    date: "2026-09-29",
    entries: [
      {
        kind: "melhoria",
        title: "Editar uma tarefa sem sair dos Objetivos",
        body: "Dentro de um objetivo, clicar no nome de uma tarefa abre-a para edição — a mesma janela do resto da app, com descrição, data, responsável, subtarefas, comentários e ligações. Também as já feitas. Antes só dava para mudar a ordem, fechar, criar e eliminar: para tudo o resto era preciso ir procurá-la ao espaço onde vive.",
      },
    ],
  },
  {
    version: "1.38.0",
    date: "2026-09-29",
    entries: [
      {
        kind: "novo",
        title: "Cada objetivo mostra as suas tarefas",
        body: "Um objetivo passa a dar contexto a uma série de tarefas, e não só a apontar para a próxima. O cartão continua a destacar UM passo — ver seis coisas por fazer onde se queria ver a próxima é o peso que esta vista existe para não criar — mas agora abre. Lá dentro estão todas as tarefas do objetivo, com a data e uma etiqueta para as que estão no plano de hoje, e dá para arrastar para mudar a ordem, eliminar e criar novas sem sair dali. Abre-se um de cada vez.",
      },
      {
        kind: "novo",
        title: "\"E agora?\" — a pergunta no fim de cada passo",
        body: "Um objetivo perde-se sempre no mesmo sítio: entre fechar um passo e decidir o seguinte. Nesse intervalo não está em lado nenhum, e semanas depois reaparece pela pior via. Agora, quando um objetivo fica sem próximo passo, aparece uma pergunta com três respostas — o próximo passo é meu, fiquei à espera de alguém, está conseguido. Aparece de qualquer ecrã, e qualquer das respostas põe o objetivo num sítio onde volta a ser visto.",
      },
      {
        kind: "novo",
        title: "De quem é a bola",
        body: "Um objetivo pode estar à espera de outra pessoa — deleguei, pedi, perguntei. Esses saem do peso do dia mas não desaparecem: ficam na sua secção, com o nome de quem tem a bola e há quanto tempo. É o único sítio da app onde o tempo parado aparece, e é de propósito: esperar uma resposta há três semanas não é uma falha de quem cá está, é o aviso que faltava. O ecrã abre com uma frase — quantos estão comigo, quantos à espera, quantos por clarificar.",
      },
      {
        kind: "novo",
        title: "Prazos a sério, ao lado do horizonte",
        body: "O horizonte grosseiro — este mês, este trimestre, este ano — continua a ser o certo para o que é escolha nossa. Mas um prazo imposto por outros é um facto, não uma aspiração, e escondê-lo não protege de nada: só tira o aviso. Um objetivo passa a poder ter uma data verdadeira, com quem a pediu e a referência do processo. Um prazo que passa lê-se como atraso e nunca como falha, e a cor nunca vai sozinha — vem sempre a palavra ao lado.",
      },
      {
        kind: "novo",
        title: "Ponto de situação",
        body: "Uma nota curta em cada objetivo, editável no próprio cartão, com a data da última vez que mudou. Existe pelo custo de voltar: pegar numa coisa duas semanas depois obriga a reconstruir onde se ia, e é esse custo que faz desistir dela. Um objetivo que ainda não teve passo nenhum também deixou de perguntar \"qual é o primeiro passo?\" para perguntar \"o que precisas de saber primeiro?\" — que é a pergunta certa quando uma coisa acabou de chegar.",
      },
      {
        kind: "melhoria",
        title: "A ordem dos passos passou a significar alguma coisa",
        body: "A ordem era por prioridade e, em caso de empate — que é quase sempre, porque poucas tarefas levam prioridade — pela posição na lista onde a tarefa vive. Resultado: o próximo passo de um objetivo mudava por se ter arrumado o Principal. Agora vem primeiro o que foi planeado para hoje, depois o que tem data mais próxima, depois a prioridade, e só no fim a mais antiga. E a partir do momento em que arrastas alguma coisa dentro do objetivo, passa a mandar a tua arrumação — que fica.",
      },
      {
        kind: "melhoria",
        title: "O aviso de excesso conta só o que é teu",
        body: "Antes avisava quando havia mais de cinco objetivos a andar. Mas há objetivos que chegam de fora, e avisar de que são muitos era repreender por trabalho que ninguém pediu. Agora conta só os que estão à espera de um passo teu, que é o único número em que podes mexer.",
      },
      {
        kind: "correção",
        title: "Editar e eliminar um objetivo voltaram a estar ao alcance",
        body: "No computador, os botões de editar, eliminar e pôr à espera ficavam invisíveis mesmo com o rato em cima do cartão. No telemóvel apareciam, e foi por isso que passou despercebido.",
      },
    ],
  },
  {
    version: "1.37.0",
    date: "2026-09-28",
    entries: [
      {
        kind: "novo",
        title: "Objetivos",
        body: "Um sítio para o porquê do trabalho, e para o horizonte que fica para lá do dia. Um objetivo não contém tarefas — as tarefas apontam para ele, como já apontam para uma área. Cada um mostra o próximo passo, que é a peça central: sem uma acção concreta ao lado, um objetivo é uma declaração de intenções, e essas não movem ninguém. O porquê fica sempre à vista, por baixo do nome. E um objetivo ainda sem tarefa nenhuma pede o primeiro passo ali mesmo, em vez de ficar a existir como intenção.",
      },
      {
        kind: "novo",
        title: "O horizonte é grosseiro, e não uma data",
        body: "Este mês, este trimestre, este ano, um dia. Uma data que passa fica registada como falha; um trimestre que roda é só voltar a decidir. Um objetivo pode ainda ser posto em espera — para dizer quais são os desta temporada sem desistir dos outros — ou marcado como \"já não é para agora\", que é a mesma informação sem a palavra que envergonha.",
      },
      {
        kind: "melhoria",
        title: "O que cada objetivo já levou",
        body: "Em vez de uma percentagem — que seria falsamente precisa, porque as tarefas que faltam podem ser as difíceis — mostra-se o que já foi feito: quantas tarefas lá foram, e quantas ainda esperam. É de propósito que não há nenhum aviso de \"parado há tanto tempo\": uma lista do que não andou não produz acção.",
      },
    ],
  },
  {
    version: "1.36.1",
    date: "2026-09-28",
    entries: [
      {
        kind: "correção",
        title: "Linhas de ligação a atravessar o ecrã sem razão",
        body: "Uma tarefa rolada para fora da sua coluna não deixa de ter posição — continua algures, muitas vezes ainda dentro do ecrã, num sítio onde não está desenhada. A linha ia ter com ela, e o resultado era um traço a cortar o quadro a apontar para nada. Agora a linha só se desenha até onde a tarefa está mesmo visível: se estiver meio a sair, acaba na beira da coluna a apontar na direcção certa; se estiver fora de vista, não há linha nenhuma.",
      },
    ],
  },
  {
    version: "1.36.0",
    date: "2026-09-25",
    entries: [
      {
        kind: "novo",
        title: "Tarefas ligadas",
        body: "No quadro, cada cartão tem um símbolo de ligação — sempre visível se já tiver ligações, e a aparecer com o rato em cima se não tiver. Carregas nele, uma linha passa a seguir o rato, e clicas na outra tarefa para fechar a ligação. Esc desiste. Passar o rato por um cartão ligado mostra todas as linhas que ele tem; fora disso o quadro fica limpo, sem teia de aranha. Uma ligação não tem lados: A–B é o mesmo que B–A, e liga tarefas do mesmo espaço.",
      },
      {
        kind: "novo",
        title: "As ligações aparecem no detalhe da tarefa",
        body: "No detalhe, entre as subtarefas e os comentários, ficam listadas as ligações da tarefa — com o nome de cada uma do outro lado. Dali desfazem-se, e criam-se novas procurando pelo nome. Quando a tarefa do outro lado já está concluída, isso vê-se: riscada, com um visto e a palavra ao lado. Uma ligação a algo fechado não é a mesma informação que uma ligação a trabalho em curso — uma diz \"isto já foi tratado\", a outra \"isto ainda te espera\".",
      },
    ],
  },
  {
    version: "1.35.0",
    date: "2026-09-25",
    entries: [
      {
        kind: "novo",
        title: "N cria uma tarefa em qualquer sítio da app",
        body: "Carregar em N — sem estar a escrever noutro campo — abre uma caixa para escrever uma tarefa e mais nada. Vai sempre para a Entrada, de propósito: o valor disto é não interromper o que estavas a fazer, e perguntar-te o espaço, a data e a prioridade transformava dez segundos numa ida ao formulário. Enter guarda e deixa escrever outra, Esc fecha, e o que foi guardado fica à vista para se ver que ficou.",
      },
      {
        kind: "melhoria",
        title: "No planeamento, a tarefa nova entra com as candidatas",
        body: "Estava no fundo da coluna do plano e entrava já planeada. Estava errado: o que te lembras a meio do planeamento não é necessariamente para hoje — muitas vezes é só uma coisa que não podia ficar por escrever. Passa para o topo das candidatas, fora de qualquer zona de largar, e entra por escolher. Vai para o plano pelo mesmo caminho das outras.",
      },
      {
        kind: "correção",
        title: "A lista por pessoa dizia \"falta fechar a tarefa\" a mais",
        body: "Uma tarefa sem subtarefas, ou com todas feitas, aparecia com uma linha a dizer que faltava fechá-la. Quem recebe a lista quer saber o que falta fazer, e isso é assunto de quem gere a tarefa, não de quem a executa. A linha dos passos passa a aparecer só quando ainda há passos por dar.",
      },
    ],
  },
  {
    version: "1.34.0",
    date: "2026-09-25",
    entries: [
      {
        kind: "novo",
        title: "Criar uma tarefa a meio do planeamento",
        body: "No fundo da coluna do plano há agora um \"Nova tarefa\". O que te lembras enquanto montas o dia entra já no plano, sem bloco — arrastas depois para o pedaço que lhe servir. Vai para a Entrada, porque escolher o espaço a meio do planeamento era interromper o que estavas a fazer para responder a uma pergunta que pode esperar. Enter cria e deixa o campo aberto; sair do campo cria também; Escape desiste.",
      },
      {
        kind: "novo",
        title: "A lista de tarefas de cada pessoa, pronta a copiar",
        body: "No Diretório, cada contacto passa a ter um botão que abre a lista das tarefas por que essa pessoa é responsável — agrupadas por espaço, por prioridade e data, com o estado das subtarefas. Texto simples e não Markdown, porque isto vai para um email ou uma mensagem onde os asteriscos aparecem como lixo. Tem um botão para copiar tudo, e outro para guardar em ficheiro. As referências que são endereços ficam de fora: um link do Planner tem duzentos caracteres e cinco deles tornavam a lista ilegível; as que são texto, como um assunto de email, continuam lá.",
      },
    ],
  },
  {
    version: "1.33.2",
    date: "2026-09-24",
    entries: [
      {
        kind: "melhoria",
        title: "Um atalho para o temporizador, ao fundo da barra lateral",
        body: "Ao lado do atalho da pesquisa, uma ligação discreta abre o 2e Timer numa janela pequena e à parte. Janela e não separador: um temporizador serve para ficar a um canto do ecrã enquanto se trabalha noutro sítio. Carregar outra vez traz para a frente a janela que já está aberta, em vez de abrir uma segunda.",
      },
    ],
  },
  {
    version: "1.33.1",
    date: "2026-09-24",
    entries: [
      {
        kind: "bastidores",
        title: "O servidor passou a alojar uma segunda app, em /2et",
        body: "Uma aplicação independente — nada a ver com a Flow — passa a ser servida no mesmo endereço, em /2et. Não partilha código nem dados com a Flow, não entra na sua construção, e apagá-la não mexe em nada aqui. Fica registado porque o servidor deixou de servir só uma coisa.",
      },
    ],
  },
  {
    version: "1.33.0",
    date: "2026-09-23",
    entries: [
      {
        kind: "novo",
        title: "O Hoje lembra-se dos blocos que deixaste abertos",
        body: "Abrir ou fechar um bloco passa a ficar guardado, e assim continua da próxima vez que entrares. Só o que decides à mão é que fica: um bloco em que nunca tocaste continua a seguir a regra de sempre — abre o primeiro que ainda tem trabalho, os outros ficam fechados —, e é isso que faz a regra continuar a valer para os blocos que criares de novo. A memória é deste aparelho: no telemóvel podes querer tudo fechado e no computador não.",
      },
    ],
  },
  {
    version: "1.32.1",
    date: "2026-09-23",
    entries: [
      {
        kind: "correção",
        title: "No telemóvel o título da tarefa ficava esmagado",
        body: "Na lista, a referência, a data e o responsável disputavam a mesma linha que o título — e ganhavam sempre, porque não encolhiam. Num iPhone sobravam cerca de 32 pixéis para o nome da tarefa. Num ecrã estreito essa tira passa para baixo do título, alinhada com ele: tudo continua à vista, e o nome volta a ter a linha inteira. Em ecrã largo fica como estava.",
      },
      {
        kind: "melhoria",
        title: "Sair do campo cria a subtarefa que lá estiver",
        body: "Escrever uma subtarefa e clicar noutro sítio deitava o texto fora — só o Enter é que a criava. Agora sair do campo grava o que lá está. O Enter continua a criar e a deixar o cursor no campo, para se escreverem várias de enfiada; sair do campo cria e deixa o cursor onde clicaste. Para desistir do que escreveste, Escape.",
      },
      {
        kind: "melhoria",
        title: "Os nomes das tarefas deixam de ser cortados",
        body: "Na lista, um nome comprido acabava em reticências — \"Protocolo celebrado com o CCD/ISSA – Ac…\" — mesmo quando havia espaço na linha seguinte. Numa lista o nome é a única coisa que se lê, e cortado não diz o que a tarefa é. Passa a ocupar as linhas de que precisar, como já acontecia nas subtarefas. O mesmo para a pista do próximo passo, por baixo do nome.",
      },
    ],
  },
  {
    version: "1.32.0",
    date: "2026-09-22",
    entries: [
      {
        kind: "novo",
        title: "Os links do detalhe abrem-se com um clique",
        body: "No detalhe de uma tarefa, uma referência que é endereço ganha um botão ao lado para abrir — e o campo continua a ser campo, para se poder editar como sempre. Um botão em vez de transformar o campo em ligação: um campo que às vezes é caixa de texto e às vezes é link obriga a adivinhar qual dos dois está à frente. Nos comentários, os endereços ficam clicáveis no próprio texto. E as ligações escritas dentro da descrição aparecem listadas por baixo dela, porque dentro de uma caixa de edição não há como tornar um endereço clicável.",
      },
      {
        kind: "melhoria",
        title: "As subtarefas mostram o texto todo",
        body: "No detalhe da tarefa, uma subtarefa comprida era cortada a meio com reticências. Uma subtarefa é uma frase e não um rótulo — \"enviar sgc para correção de cabimento\" cortada não diz o que é preciso fazer —, e ali há largura de sobra. Passa a ocupar as linhas de que precisar.",
      },
    ],
  },
  {
    version: "1.31.0",
    date: "2026-09-22",
    entries: [
      {
        kind: "correção",
        title: "Dar o passo do dia fazia a tarefa sumir do Hoje",
        body: "Desde ontem, dar o passo do dia a uma tarefa tira-lhe a data — e a vista Hoje escolhia o que mostrar apenas pela data. Resultado: a tarefa desaparecia no mesmo instante em que se fazia o trabalho, e quando era a última do bloco levava o bloco inteiro atrás, com o progresso do dia a recuar. O Hoje passa a mostrar também o que está planeado para hoje, tenha data ou não — é o plano que diz a que dia uma tarefa pertence, a data é outra coisa.",
      },
      {
        kind: "novo",
        title: "Um bloco despachado fica assinalado, no fim",
        body: "Quando todas as tarefas de um bloco têm o seu passo dado, o bloco passa a mostrar-se como despachado: com um visto, a palavra ao lado, e descido para o fim da lista. Fica fechado, e abre-se ao clique com as tarefas lá dentro — continua à vista, porque o dia se fez com ele, mas deixa de disputar atenção com o que falta. E abre-se por omissão o primeiro bloco que ainda tem trabalho, não o primeiro da lista.",
      },
    ],
  },
  {
    version: "1.30.1",
    date: "2026-09-22",
    entries: [
      {
        kind: "correção",
        title: "As referências que são links já parecem links",
        body: "Uma referência que abre uma página, uma que abre o Obsidian e um assunto de email que se copia estavam todas vestidas do mesmo cinzento, sem sublinhado e sem cursor de mão — não havia como saber qual era qual sem clicar, e nenhuma parecia clicável. As que levam a algum lado passam a azul, com sublinhado ao passar o rato; as que copiam ficam discretas como estavam. O que cada uma faz não mudou.",
      },
    ],
  },
  {
    version: "1.30.0",
    date: "2026-09-22",
    entries: [
      {
        kind: "correção",
        title: "Uma subtarefa fechada noutro dia aparecia como feita hoje",
        body: "O plano do dia usava a hora da última alteração da subtarefa para saber quando ela tinha sido fechada, e isso não serve: acrescentar uma subtarefa reordena todas as outras, e a hora de todas passava a ser agora. Uma subtarefa fechada há dias ressuscitava como o passo de hoje. Passa a haver um registo próprio do momento em que cada coisa é dada por concluída. As que já estavam fechadas antes disto não contam para dia nenhum — não se inventa uma hora que não se sabe.",
      },
      {
        kind: "novo",
        title: "Dado o passo do dia, a tarefa larga a data",
        body: "Quando fechas a subtarefa que o plano pedia para hoje, a tarefa deixa de ter data. O que ela pedia hoje ficou feito, e mantê-la com a data de hoje fazia-a aparecer amanhã como atrasada por um trabalho que não estava em falta. Ela continua no plano de hoje, com a marca \"feito por hoje\" — só a data sai. Amanhã volta ao sítio de onde veio, por agendar, à espera de ser escolhida outra vez.",
      },
      {
        kind: "novo",
        title: "Um aviso a dar conta do passo dado",
        body: "Fechar o passo do dia passa a mostrar um aviso: quanto do bloco já está feito, e que a data saiu da tarefa. Essa última parte é a que mais interessa não ficar calada — é uma alteração que a aplicação faz sozinha, e descobri-la mais tarde sem explicação seria pior do que não a fazer. Quando o bloco fica despachado, o aviso diz-lhe o nome.",
      },
    ],
  },
  {
    version: "1.29.1",
    date: "2026-09-22",
    entries: [
      {
        kind: "melhoria",
        title: "O responsável passou a uma bolinha com as iniciais",
        body: "Era bolinha mais nome por extenso, e num cartão que já leva título, referência, data, área e contador de subtarefas um \"Lúcio Lourenço\" inteiro roubava uma linha a cada tarefa atribuída. Agora são duas letras no canto superior direito. O que se procura de relance é \"isto é meu ou de outra pessoa?\", e a isso as iniciais respondem tão bem como o nome — que continua lá, ao passar o rato por cima, para desfazer a dúvida quando duas pessoas partilham iniciais. No quadro, a bolinha divide o canto com o menu \"⋯\" em vez de somar-se a ele: nunca se vêem ao mesmo tempo.",
      },
    ],
  },
  {
    version: "1.29.0",
    date: "2026-09-21",
    entries: [
      {
        kind: "novo",
        title: "\"Feito por hoje\" — o passo do dia, representado",
        body: "Fechar a subtarefa activa não fecha a tarefa: uma tarefa grande continua por fazer depois de se lhe dar um passo. Mas a acção que o plano lhe pedia hoje ficou feita, e isso passa a ver-se. A subtarefa que fechaste fica à vista, riscada, durante o resto do dia — em vez de a linha saltar logo para o passo seguinte, que já é de amanhã —, a tarefa recebe a marca \"feito por hoje\" e desce para debaixo do que ainda falta, sem chegar ao fundo onde ficam as concluídas.",
      },
      {
        kind: "correção",
        title: "O plano do dia nascia meio cumprido",
        body: "Uma tarefa trazida para hoje com uma subtarefa fechada noutro dia entrava a contar como progresso, e o dia começava a dizer \"2/9\" sem que nada tivesse sido feito. O número media o histórico em vez do dia. Agora só conta o passo dado HOJE — esta manhã, o plano teria dito 0/9, que é a verdade.",
      },
    ],
  },
  {
    version: "1.28.1",
    date: "2026-09-21",
    entries: [
      {
        kind: "melhoria",
        title: "As tarefas concluídas descem para o fim do bloco",
        body: "No plano do dia, uma tarefa fechada deixa de ficar entre as que ainda falta fazer: desce para o fim do seu bloco, riscada. Continua à vista — serviste-te dela hoje e escondê-la seria apagar trabalho feito —, mas deixa de disputar a atenção com o que está por fazer. A que acabas de fechar fica um instante no sítio, para se ver o risco a ser desenhado, e só depois desce. Uma tarefa apenas começada não se mexe: continua a ser trabalho por fazer.",
      },
      {
        kind: "correção",
        title: "O risco seguia o círculo em vez da tarefa",
        body: "Uma tarefa dada por concluída que ainda tivesse uma subtarefa em aberto aparecia sem o risco no título, como se estivesse por fazer. O risco passa a seguir o estado da própria tarefa.",
      },
    ],
  },
  {
    version: "1.28.0",
    date: "2026-09-20",
    entries: [
      {
        kind: "novo",
        title: "O responsável aparece nas tarefas",
        body: "Quando uma tarefa está atribuída a alguém, o nome dessa pessoa passa a ver-se no próprio cartão, na lista e no quadro — já se via no planeamento e nos blocos do dia. Uma tarefa que é de outra pessoa lê-se de maneira diferente de uma que é nossa: não é trabalho para fazer, é trabalho para acompanhar, e isso não devia obrigar a abrir o detalhe.",
      },
      {
        kind: "correção",
        title: "O detalhe da tarefa fechava-se ao mudar de espaço",
        body: "Mudar uma tarefa de espaço de trabalho fazia a janela de edição desaparecer a meio, como se a acção tivesse corrido mal — tinha corrido bem, mas a tarefa saía da lista que estava a alimentar a janela. Agora fica aberta, e mostra logo o espaço novo.",
      },
      {
        kind: "correção",
        title: "Os Blocos contavam tarefas que já lá não estavam",
        body: "A página dos Blocos anunciava tarefas arrumadas em blocos onde já não havia nada — às vezes de dias antes. Contava as concluídas, que guardam o bloco onde foram feitas de propósito, e também as que ficaram sem dia nenhum. Passa a contar só o que está mesmo por fazer e tem dia marcado.",
      },
      {
        kind: "novo",
        title: "A Flow avisa quando perde o servidor",
        body: "Se o Pi deixar de responder — rede em baixo, túnel caído, telemóvel fora de alcance —, aparece uma barra a dizê-lo, com um botão para tentar de novo. Até agora isso acontecia em silêncio: o ecrã ficava com os dados da última atualização, com um ar perfeitamente normal, e aceitava cliques que não chegavam a lado nenhum. Quando a ligação volta, também o diz — as alterações feitas durante a queda não foram guardadas e vale a pena confirmá-las.",
      },
      {
        kind: "bastidores",
        title: "Metade dos pedidos ao Pi desapareceram",
        body: "Cada parte do ecrã pedia os seus dados por sua conta, e várias pediam o mesmo ao mesmo tempo: com o detalhe de uma tarefa aberto, a lista de espaços era pedida três vezes de cinco em cinco segundos para trazer exatamente o mesmo. Agora cada endereço é pedido uma só vez e a resposta é partilhada por quem precisa dela. São menos de metade dos pedidos, e abrir uma tarefa passou a aproveitar o que o ecrã por baixo já tinha em vez de ir buscar tudo outra vez.",
      },
    ],
  },
  {
    version: "1.27.0",
    date: "2026-09-18",
    entries: [
      {
        kind: "novo",
        title: "Comentários nas tarefas",
        body: "Cada tarefa passa a ter comentários, por baixo das subtarefas: a descrição diz o que a tarefa é, os comentários dizem o que se passou. Enter guarda, Shift+Enter faz parágrafo, e cada um mostra quando foi escrito — e se foi editado depois. Num espaço cifrado, o comentário é cifrado como o título: um comentário costuma dizer mais do que o nome da tarefa.",
      },
      {
        kind: "novo",
        title: "Ligações de aplicação no campo referência",
        body: "Uma referência como obsidian://open?vault=… passa a abrir a aplicação com um clique, em vez de ficar só como texto para copiar. Funciona com qualquer esquema — message://, zotero://, x-devonthink-item:// —, e os três que executam código a partir de um endereço continuam a ser tratados como texto.",
      },
      {
        kind: "melhoria",
        title: "A referência voltou para cima da descrição",
        body: "É por ela que se chega ao sítio onde o trabalho está — o email, a nota, o processo — e isso consulta-se mais vezes do que se lê a descrição.",
      },
      {
        kind: "correção",
        title: "O detalhe da tarefa estava atarracado à direita",
        body: "A coluna das propriedades era estreita de mais e os valores compridos cortavam — \"Decido com outros\" aparecia como \"Decido com o…\". A coluna e a janela alargaram o suficiente para nada cortar.",
      },
    ],
  },
  {
    version: "1.26.0",
    date: "2026-09-17",
    entries: [
      {
        kind: "novo",
        title: "Ver as candidatas por secção ou por responsabilidade",
        body: "No planeamento há um interruptor para escolher como as candidatas se arrumam: pelas secções dos quadros, que é onde o trabalho vive, ou pelo grau de responsabilidade da roda — Executo, Decido com outros, Delego, Acompanho, e por fim o que ainda não foi classificado. Dentro de cada grupo, a ordem é sempre por prioridade.",
      },
      {
        kind: "melhoria",
        title: "O check está onde o trabalho está",
        body: "Numa tarefa com uma subtarefa por fazer, o círculo de concluir passa a estar na linha da subtarefa e não na da tarefa-mãe — é ali que o compromisso do dia se cumpre. E depois de concluíres uma subtarefa ela fica à vista, riscada, antes de a linha avançar para a seguinte: o trabalho feito deixa de desaparecer sem se ver.",
      },
      {
        kind: "novo",
        title: "Reordenar as tarefas dentro dos blocos",
        body: "No plano do dia, cada tarefa tem uma alça à esquerda para a arrastar. Reordena dentro do bloco, ou arrasta-a para outro bloco — a ordem fica guardada.",
      },
      {
        kind: "melhoria",
        title: "Referência e responsável à vista no plano do dia",
        body: "A referência de cada tarefa deixa de esperar pelo rato: está sempre visível, e continua a abrir a ligação ou a copiar o texto com um clique. Ao lado aparece o responsável, quando existe.",
      },
    ],
  },
  {
    version: "1.25.0",
    date: "2026-09-17",
    entries: [
      {
        kind: "correção",
        title: "Arrastar tarefas para os blocos funciona",
        body: "Não pegava. A face do cartão era um botão, e a biblioteca de arrastar recusa-se a começar um arrasto a partir de um elemento clicável — só funcionava nas frestas entre os controlos. A face passou a ser a alça, e agora arrasta-se de qualquer ponto do cartão.",
      },
      {
        kind: "novo",
        title: "Instruções em cada bloco",
        body: "Cada bloco pode ter um texto sobre como o executar — \"telefone em silêncio, email fechado\" — que fica guardado na configuração. No plano do dia aparece um sinal ao lado do nome do bloco: clica para ler, clica outra vez para fechar.",
      },
      {
        kind: "novo",
        title: "Os blocos abrem e fecham",
        body: "No plano do dia, o primeiro bloco começa aberto e os outros fechados. O dia começa no primeiro, e ver os cinco ao mesmo tempo é ver trabalho que ainda não é para agora. Fica como o deixares.",
      },
      {
        kind: "novo",
        title: "Passado o dia, as tarefas largam os blocos",
        body: "Um bloco é a arrumação de um dia. Uma tarefa que fique por fazer deixa de pertencer ao bloco onde estava, para não reaparecer no bloco da semana passada quando a voltares a planear. As que foram concluídas mantêm o bloco — é o registo de onde o trabalho foi feito.",
      },
      {
        kind: "melhoria",
        title: "O Hoje diz a data e de que é feito o dia",
        body: "O título da página passa a ser a data por extenso, e acima da barra de progresso aparece a contagem das tarefas planeadas por área — de que é feito o dia, antes de dizer quanto dele já foi.",
      },
      {
        kind: "melhoria",
        title: "Clicar numa tarefa abre-a",
        body: "No plano do dia e no planeamento, todo o rectângulo da tarefa abre a edição. O lápis desapareceu por já não ser preciso. O título só se edita no modal — não há mais edição no meio da lista.",
      },
    ],
  },
  {
    version: "1.24.0",
    date: "2026-09-17",
    entries: [
      {
        kind: "novo",
        title: "Blocos: o dia dividido pelos pedaços da tua agenda",
        body: "Há uma entrada nova na barra lateral, ao lado das Áreas. Cada bloco tem um nome, quanto tempo tem ao todo e quanto se conta por cada tarefa que lá entra — e a página diz-te logo quantas tarefas cabem. Criar um bloco por cada pedaço que reservas na agenda: manhã, tarde, fim do dia.",
      },
      {
        kind: "novo",
        title: "No planeamento, as tarefas vão para blocos",
        body: "Do lado direito do \"Planear o dia\" estão os teus blocos em vez das secções. Arrasta uma tarefa para um bloco, ou usa o \"+\" do cartão para escolher da lista — que é o caminho no telemóvel, onde as duas metades vivem em separadores. Quem não souber ainda em que bloco cabe fica em \"Sem bloco\" e continua a contar para o plano.",
      },
      {
        kind: "novo",
        title: "Cada bloco diz se tem folga, se está cheio ou a abarrotar",
        body: "Uma barra por bloco, com a conta feita a partir do que configuraste. Cheio é quando já não cabe mais uma tarefa, e não só quando os minutos batem certo: um bloco de 90 minutos com tarefas de 45 está cheio com duas. O excesso sai para fora da barra, em âmbar e não em vermelho — um dia com trabalho a mais é uma informação, não uma falha. A palavra vem sempre ao lado da cor.",
      },
      {
        kind: "novo",
        title: "O Hoje passa a mostrar o dia pelos blocos",
        body: "Terminado o planeamento, cada bloco aparece com as suas tarefas dentro e com a mesma barra — agora também a dizer quanto já está feito. Podes concluir com um clique e editar pelo lápis. Numa tarefa com subtarefas, o clique fecha a primeira subtarefa por fazer e não a tarefa toda: numa tarefa grande, o que se planeia para o dia é o próximo passo dela.",
      },
    ],
  },
  {
    version: "1.23.0",
    date: "2026-09-17",
    entries: [
      {
        kind: "melhoria",
        title: "As candidatas dizem tudo o que é preciso para escolher",
        body: "Nada trunca: o nome da tarefa lê-se inteiro, e por baixo aparece a próxima subtarefa por fazer — que é com ela que o compromisso do dia é assumido numa tarefa grande. Cada cartão mostra também o responsável, a área e a data, e ganhou um lápis para editar a tarefa sem sair do planeamento. Ficam ordenadas por prioridade dentro de cada grupo.",
      },
      {
        kind: "melhoria",
        title: "Tudo arrumado por secção, dos dois lados",
        body: "As candidatas passam a estar agrupadas pelas secções dos quadros, e não já num grupo \"Por terminar\" à cabeça — o que estava atrasado continua bem visível pela etiqueta vermelha da data, mas no sítio onde a tarefa vive. Do lado do plano, uma chaveta à direita abraça as tarefas de cada secção e diz o nome dela e quantas são.",
      },
      {
        kind: "novo",
        title: "Quanto de cada área leva o dia",
        body: "Por cima do plano, um contador diz quantas das tarefas escolhidas são de cada área da roda. É a leitura que a roda da responsabilidade dá ao mês, aplicada ao dia que estás a montar — sem juízo nenhum sobre o equilíbrio, só a conta.",
      },
    ],
  },
  {
    version: "1.22.0",
    date: "2026-09-16",
    entries: [
      {
        kind: "novo",
        title: "Planear o dia passou a ser um sítio",
        body: "Há um ecrã \"Planear o dia\", com um botão no Hoje. À esquerda as candidatas em cartões, com a prioridade na cor do rebordo, a área e a data; à direita o plano a crescer enquanto o fazes. Um clique põe, um clique tira. No topo escolhes se estás a planear hoje ou amanhã, e tudo no ecrã passa a referir-se a esse dia. Em telemóvel as duas metades ficam em separadores, a um toque uma da outra. Abrir, clicar, concluir — antes eram seis passos, e só no último é que vias o que tinhas planeado.",
      },
      {
        kind: "novo",
        title: "O que ficou por terminar aparece primeiro",
        body: "O primeiro grupo das candidatas é o que ficou por fazer de dias anteriores. É o que mais interessa quando se senta a planear, e até aqui não estava em lado nenhum: o Hoje não mostra dias anteriores de propósito, e essas tarefas ficavam esquecidas no quadro com uma data velha. A planear amanhã, o grupo inclui também o que ficar por fazer hoje.",
      },
      {
        kind: "melhoria",
        title: "Ter data de hoje deixa de significar estar no plano",
        body: "Uma tarefa a que puseste data no quadro é uma intenção, não um compromisso. Passa a aparecer nas candidatas, com a data à vista, à espera de ser escolhida — em vez de entrar no plano por si. Antes contradizia-se com o Hoje, que decide pelo campo de planeada: a mesma tarefa aparecia dentro do plano num ecrã e fora dele no outro. E tirar do plano devolve a tarefa exactamente ao estado em que estava, em vez de lhe apagar a data.",
      },
      {
        kind: "melhoria",
        title: "Acabou o interruptor Planeamento/Execução",
        body: "Marcar uma data deixa de dar dois resultados diferentes conforme um interruptor no cabeçalho. O que acrescentas no ecrã de planeamento é plano; o que ganha data durante o dia, em qualquer outro sítio, é extra. Era fácil esquecer o interruptor ligado ou desligado — e ele aplicava-se também no detalhe da tarefa e na vista lista, onde não havia nada no ecrã a avisar. A prancha azul do quadro também saiu, junto com a zona \"Fazer amanhã\", que passou a ser o selector de dia.",
      },
    ],
  },
  {
    version: "1.21.0",
    date: "2026-09-16",
    entries: [
      {
        kind: "novo",
        title: "Exportar um espaço em Markdown",
        body: "O Principal, o Backlog e cada projeto ganham um botão de descarregar no cabeçalho, e a mesma acção no menu \"...\" de cada um na barra lateral — por ali exportas um projeto sem o abrir. Dá um ficheiro .md com a data e a hora da exportação, um resumo de quantas tarefas há e quantas estão feitas, e depois as tarefas agrupadas pelas secções do quadro — por fazer primeiro, concluídas no fim. Cada tarefa leva as caixas de marcar, as subtarefas por baixo, a descrição, e o que tiver de prioridade, data, área, responsável, etiquetas e referência. Uma secção vazia continua a aparecer, e tarefas sem secção vão para um grupo no fim, para nada ficar de fora.",
      },
      {
        kind: "bastidores",
        title: "A exportação de um espaço cifrado sai legível",
        body: "Num espaço cifrado o servidor só guarda criptograma, por isso o ficheiro é montado no teu browser, depois de a chave ser usada — de outra forma sairia cheio de texto ilegível. Se o espaço estiver trancado, o botão avisa em vez de exportar.",
      },
    ],
  },
  {
    version: "1.20.0",
    date: "2026-09-16",
    entries: [
      {
        kind: "melhoria",
        title: "O detalhe da tarefa cabe agora num ecrã",
        body: "Uma tarefa com a descrição vazia ocupava 801 pixels de altura; passa a ocupar 474. As oito propriedades — espaço, responsável, área, prioridade e as outras — deixam de ter o rótulo por cima e o valor por baixo, e passam a uma linha só, com o rótulo à esquerda e o valor à direita.",
      },
      {
        kind: "melhoria",
        title: "A descrição cresce com o texto",
        body: "A caixa da descrição esticava para acompanhar a coluna das propriedades, e uma descrição vazia aparecia como um rectângulo cinzento de 411 pixels — a maior mancha do painel, a dizer nada. Agora começa em três linhas e cresce à medida que escreves, até passar a rolar. A descrição subiu também para o topo, acima da referência: é o conteúdo, e começava a meio da altura.",
      },
      {
        kind: "correção",
        title: "O \"Eliminar tarefa\" aparecia cortado",
        body: "O conteúdo do painel era 45 pixels mais largo do que a janela que o continha, e a margem direita ficava cortada — o que apanhava o botão de eliminar. A coluna das propriedades também alargou o suficiente para nomes de área compridos deixarem de quebrar para duas linhas.",
      },
    ],
  },
  {
    version: "1.19.0",
    date: "2026-09-15",
    entries: [
      {
        kind: "novo",
        title: "Concluir uma tarefa passa a notar-se",
        body: "O círculo dá um salto, um anel abre-se a partir dele e o visto entra a rodar. A tarefa fica onde estava durante a animação, em vez de saltar para as concluídas no mesmo instante, para se ver o trabalho a ser riscado antes de sair da lista. Quem tenha pedido menos movimento ao sistema continua a ver o círculo pintar-se, só sem o salto.",
      },
      {
        kind: "melhoria",
        title: "O círculo de concluir tem sempre a cor da prioridade",
        body: "O sombreado do círculo deixa de aparecer só quando o rato está em cima: está lá sempre, no tom da prioridade da tarefa, e o hover passa a escurecê-lo. O alvo ficou também um pouco maior. Em telemóvel e tablet, onde não existe hover, o círculo deixa de ser invisível até se lhe tocar.",
      },
      {
        kind: "melhoria",
        title: "Cartões do quadro mais compactos",
        body: "Um cartão só com título passa de 98 para 50 pixels de altura. A tira de baixo — data e referência — só aparece quando tem o que mostrar, e o menu \"⋯\" mudou-se para o canto superior direito, onde não gasta uma linha inteira só para si.",
      },
      {
        kind: "correção",
        title: "Clicar ao lado do título já não abre a edição",
        body: "Na lista, a caixa do título ocupava a largura toda da linha, por isso um clique muito à direita do texto punha o título em edição em vez de abrir a tarefa. Agora a zona de edição é exactamente a que o texto ocupa.",
      },
    ],
  },
  {
    version: "1.18.0",
    date: "2026-09-14",
    entries: [
      {
        kind: "novo",
        title: "Planear para amanhã",
        body: "A prancha de planeamento do Principal passa a ter uma zona \"Fazer amanhã\", ao lado do \"Fazer hoje\". Arrastar uma tarefa para lá marca-a com a data de amanhã e deixa-a já no plano desse dia — quando amanhã chegar, aparece no Hoje dentro do plano e não como extra. Para quem faz a revisão à noite, em vez de de manhã.",
      },
    ],
  },
  {
    version: "1.17.0",
    date: "2026-09-13",
    entries: [
      {
        kind: "novo",
        title: "Começar uma tarefa já conta para o plano",
        body: "Uma tarefa planeada que tenha subtarefas passa a contar para o plano do dia assim que concluíres uma delas — não é preciso fechar a tarefa toda. Numa tarefa grande, o difícil é começar, e exigir o fecho completo apagava esse esforço. Conta qualquer subtarefa, e não só a primeira, porque na prática fazem-se fora de ordem.",
      },
      {
        kind: "melhoria",
        title: "A barra distingue o começado do terminado",
        body: "Na barra do dia, uma tarefa fechada aparece a cheio e uma que conta por ter uma subtarefa feita aparece em tom médio. Contam as duas para o número, mas a barra não finge que uma tarefa ainda aberta está terminada.",
      },
      {
        kind: "correção",
        title: "As subtarefas concluídas não chegavam à vista Hoje",
        body: "O servidor filtrava as subtarefas por estado e por data, como faz às tarefas normais, e assim escondia justamente as concluídas. Uma subtarefa não tem data nem vida próprias — viaja com a sua tarefa — e deixa de levar esses filtros.",
      },
    ],
  },
  {
    version: "1.16.1",
    date: "2026-09-13",
    entries: [
      {
        kind: "melhoria",
        title: "O plano de hoje ficou uma zona só",
        body: "As secções do plano — Despachar, Focar, À Espera, e o que vem de fora — passam a viver dentro de uma caixa \"Plano de hoje\". Antes ficavam ao mesmo nível de \"Adicionadas hoje\" e não se via de relance o que tinha sido planeado e o que apareceu depois.",
      },
      {
        kind: "melhoria",
        title: "O Hoje só mostra hoje",
        body: "As tarefas de dias anteriores deixam de aparecer. A vista mostrava tudo com data até ao fim de hoje, atrasados incluídos, o que enchia o dia com o que ficou para trás.",
      },
      {
        kind: "melhoria",
        title: "Barra de progresso mais discreta",
        body: "O painel do topo perdeu o número gigante e o rótulo: fica uma fracção pequena e a barra de blocos a ocupar a largura. O gráfico passa a ser o conteúdo, e o texto sai da frente.",
      },
    ],
  },
  {
    version: "1.16.0",
    date: "2026-09-13",
    entries: [
      {
        kind: "melhoria",
        title: "O Hoje mostra o dia em grande",
        body: "No topo do Hoje há agora um painel com o resultado do dia: o número de tarefas do plano já feitas, em corpo grande, e uma barra em que cada tarefa é um bloco — conta-se de relance, o que uma percentagem não permite. As extra aparecem como blocos próprios, a seguir a um intervalo, para se ver que foram trabalho a mais.",
      },
      {
        kind: "melhoria",
        title: "As tarefas do plano agrupadas pela origem",
        body: "Em vez de uma lista só, o plano do dia aparece dividido por zonas: as tarefas que vieram do Principal ficam na sua coluna — Despachar, Focar, À Espera — e as de outros sítios numa zona com o nome de onde vieram. Cada zona traz a sua própria contagem.",
      },
      {
        kind: "melhoria",
        title: "As concluídas ficam à vista",
        body: "As tarefas feitas deixam de ir para uma dobra no fim e ficam na zona de onde vieram, com o nome riscado mas o cartão inteiro — são a prova do trabalho do dia, e escondê-las era esconder metade da história.",
      },
      {
        kind: "melhoria",
        title: "No Hoje o modo só se mostra",
        body: "O botão que liga e desliga o Planeamento sai do Hoje: ali o modo é informação, não comando. Continua a ser botão no Principal, no Backlog e nos outros ecrãs, que é onde o planeamento se faz.",
      },
    ],
  },
  {
    version: "1.15.0",
    date: "2026-09-13",
    entries: [
      {
        kind: "novo",
        title: "Prancha de planeamento no Principal",
        body: "Em modo Planeamento, aparece por baixo do título uma prancha azul com duas zonas. Arrasta uma tarefa para \"Fazer hoje\" e ela fica com a data de hoje, já contada no plano do dia; arrasta para \"Backlog\" e ela muda-se para lá. O botão \"Terminar planeamento\" fecha a prancha e volta ao modo Execução.",
      },
      {
        kind: "novo",
        title: "Planeamento alargado no Backlog",
        body: "No Backlog a prancha é outra: as zonas são as colunas do Principal. Arrastar uma tarefa para uma delas move-a directamente para essa coluna. Serve para o planeamento que não é do dia — decidir o que sai do Backlog e para onde vai.",
      },
      {
        kind: "melhoria",
        title: "A app veste-se de azul enquanto planeias",
        body: "O indicador de modo fica azul, o fundo ganha um tom azulado e a prancha é papel quadriculado com as zonas a tracejado, que se acendem quando lhes passas uma tarefa por cima. Foi propositadamente contido: os cartões e o texto ficam como sempre, para não trocar legibilidade por efeito.",
      },
    ],
  },
  {
    version: "1.14.1",
    date: "2026-09-13",
    entries: [
      {
        kind: "correção",
        title: "Um \"Principal\" a mais, criado na atualização",
        body: "A atualização anterior criou um segundo espaço \"Principal\", vazio, ao lado do verdadeiro. Foi removido, e o teu Principal com as 34 tarefas nunca esteve em risco. A causa era dois pedidos a correrem ao mesmo tempo durante a conversão; deixou de ser possível.",
      },
    ],
  },
  {
    version: "1.14.0",
    date: "2026-09-13",
    entries: [
      {
        kind: "novo",
        title: "Principal e Backlog passam a fazer parte da aplicação",
        body: "Os dois deixaram de ser espaços como os outros: sobem para o grupo de topo da barra lateral, entre \"Hoje\" e \"Roda\", e ganham endereço próprio — /principal e /backlog. Já não podem ser eliminados. Continuas a poder mudar-lhes o nome e a alternar entre lista e quadro.",
      },
      {
        kind: "melhoria",
        title: "\"Espaços de trabalho\" passam a \"Projetos\"",
        body: "O grupo de baixo da barra lateral chama-se agora Projetos, e é aí que continuas a criar, renomear e eliminar como sempre. A mudança de nome acompanha os textos todos: criar projeto, eliminar projeto, e as mensagens que aparecem depois.",
      },
    ],
  },
  {
    version: "1.13.0",
    date: "2026-09-12",
    entries: [
      {
        kind: "novo",
        title: "Modo Planeamento e modo Execução",
        body: "Há agora um interruptor no topo, visível em todos os ecrãs. Em Planeamento, tudo o que marcares para hoje entra no plano do dia; em Execução, que é o modo normal, entra como extra. Podes voltar ao Planeamento quantas vezes quiseres — replanear a meio da tarde conta como plano. A classificação é feita no momento em que a tarefa recebe a data e nunca é reescrita depois, por isso mudar de modo não mexe no que já passou.",
      },
      {
        kind: "novo",
        title: "A vista Hoje separa o plano do que apareceu",
        body: "Três grupos: \"Plano de hoje\", \"Adicionadas hoje\" e \"De dias anteriores\". O plano mostra o progresso em pontos cheios e vazios, e as extra concluídas aparecem à parte — dois números, nunca um só. Um plano não cumprido é apresentado sem vermelho e sem palavras de juízo: é informação, não avaliação.",
      },
      {
        kind: "melhoria",
        title: "O plano de hoje não herda o de ontem",
        body: "Uma tarefa planeada ontem e não concluída continua à vista, em \"De dias anteriores\", mas não entra no plano de hoje. E uma tarefa que marques hoje, em Planeamento, para sexta-feira, aparece no plano de sexta quando o dia chegar. Tarefas que já tinham data antes disto existir contam como planeadas.",
      },
      {
        kind: "melhoria",
        title: "Sem brilho dourado na vista Hoje",
        body: "O brilho que marca as tarefas de hoje estava em todas as linhas da vista Hoje — onde tudo é de hoje —, e um sinal que se aplica a tudo deixa de ser sinal. Sai dessa vista, e continua nas outras a marcar o que é para hoje.",
      },
    ],
  },
  {
    version: "1.12.2",
    date: "2026-09-12",
    entries: [
      {
        kind: "melhoria",
        title: "Fora a barra de adicionar tarefa do topo do quadro",
        body: "O quadro tinha uma barra \"Adicionar tarefa a este quadro\" no topo, a repetir o \"Adicionar tarefa\" que cada coluna já tem no fim. Além de duplicada, largava sempre a tarefa em \"Sem Secção\", qualquer que fosse a coluna que estivesses a ver — era a via que punha a tarefa no sítio errado. As colunas ganham o espaço que ela ocupava.",
      },
    ],
  },
  {
    version: "1.12.1",
    date: "2026-09-12",
    entries: [
      {
        kind: "melhoria",
        title: "Barras de deslocamento discretas",
        body: "No Windows, o navegador desenha sempre as barras de deslocamento, e um quadro com cinco colunas ficava com cinco barras escuras à vista, mais a da página e a horizontal — mais moldura do que conteúdo. Passam a estar invisíveis e a aparecer só quando se passa o rato pela coluna, e só existem nas colunas que têm mais tarefas do que cabem no ecrã. A largura não muda ao aparecer, por isso os cartões não saltam.",
      },
    ],
  },
  {
    version: "1.12.0",
    date: "2026-09-11",
    entries: [
      {
        kind: "melhoria",
        title: "Concluídas todas no mesmo sítio, no quadro",
        body: "As tarefas concluídas tinham uma dobra \"Concluídas\" dentro de cada coluna, o que espalhava o trabalho terminado por tantos sítios quantas as colunas. Passam a estar reunidas numa única gaveta fechada no fundo do quadro. As colunas ficam só com o que falta fazer.",
      },
      {
        kind: "melhoria",
        title: "Concluídas em linha, não em cartão",
        body: "Dentro da gaveta, cada tarefa concluída é uma linha discreta com o nome riscado, a coluna de onde veio e quando foi feita — em vez de um cartão completo com cor de prioridade, datas e etiquetas, que dava a uma tarefa terminada mais presença do que a uma por fazer. Clicar no círculo devolve-a à sua coluna.",
      },
    ],
  },
  {
    version: "1.11.1",
    date: "2026-09-10",
    entries: [
      {
        kind: "melhoria",
        title: "Referência à mão ao criar uma tarefa",
        body: "Ao criar uma tarefa, o campo da referência aparece já aberto e pronto a escrever, nas duas vistas. Na lista estava escondido atrás de um botão que era preciso descobrir e clicar; no quadro não existia de todo, e só se podia preencher depois de abrir a tarefa. O foco continua no nome, para quem só quer escrever e carregar em Enter.",
      },
    ],
  },
  {
    version: "1.11.0",
    date: "2026-09-10",
    entries: [
      {
        kind: "novo",
        title: "Subtarefas",
        body: "Cada tarefa passa a poder ter subtarefas, dentro do seu detalhe: escrevem-se na caixa em baixo, marcam-se com um toque, e arrastam-se pela pega à esquerda para mudar a ordem. Clicar no nome de uma subtarefa permite reescrevê-la. Funciona tanto na janela do quadro como ao expandir uma linha na lista.",
      },
      {
        kind: "novo",
        title: "O cartão mostra em que subtarefa vai o trabalho",
        body: "Por baixo do nome da tarefa, o cartão mostra sempre a primeira subtarefa que falta fazer, em texto mais discreto, com a contagem do que já está feito ao lado. Um cartão chamado \"Renovar contrato\" passa a dizer se estás à espera de um orçamento ou de uma assinatura. Quando todas ficam concluídas, mostra-o. Tarefas sem subtarefas ficam exactamente como estavam.",
      },
    ],
  },
  {
    version: "1.10.0",
    date: "2026-09-09",
    entries: [
      {
        kind: "novo",
        title: "Notas em cada secção",
        body: "Cada secção do quadro passa a poder ter um texto por baixo do nome — para que serve a coluna, um limite de tarefas, uma convenção. Escreve-se no menu da secção, em \"Nome e notas\", que passa a editar as duas coisas de uma vez. Aceita várias linhas, e aparece também na vista de lista.",
      },
    ],
  },
  {
    version: "1.9.1",
    date: "2026-09-09",
    entries: [
      {
        kind: "melhoria",
        title: "Anéis mais largos ao centro",
        body: "Os quatro anéis tinham todos a mesma espessura, e passam a estreitar do centro para fora. Não é só estética: o anel de dentro tem muito menos perímetro que o de fora, por isso com a mesma espessura ficava com uma fracção do espaço e as tarefas amontoavam-se lá, enquanto sobrava lugar na borda. Agora cada tarefa tem espaço parecido, esteja onde estiver.",
      },
    ],
  },
  {
    version: "1.9.0",
    date: "2026-09-09",
    entries: [
      {
        kind: "novo",
        title: "Área e responsabilidade no detalhe da tarefa",
        body: "Ao abrir uma tarefa passa a haver dois campos novos: a área e o grau de responsabilidade, ambos alteráveis ali mesmo. Aparecem tanto na janela do quadro como ao expandir uma linha na lista, e não é preciso ir à roda para classificar uma tarefa.",
      },
      {
        kind: "novo",
        title: "Arrastar pontos dentro da roda",
        body: "Um ponto já classificado pode ser arrastado para outra célula, mudando a área, o grau de responsabilidade, ou os dois de uma vez. A célula de destino acende-se enquanto arrastas. Largar fora da roda cancela, e um clique sem arrastar continua a abrir a tarefa.",
      },
    ],
  },
  {
    version: "1.8.0",
    date: "2026-09-09",
    entries: [
      {
        kind: "novo",
        title: "As fatias da roda mostram a carga de cada área",
        body: "A largura de cada fatia passa a ser proporcional ao número de tarefas: uma área com metade do trabalho ocupa metade da roda. O nome da área traz agora a percentagem e o total. Uma área sem tarefas não desaparece — fica com uma fatia mínima, para continuar a poder receber tarefas arrastadas.",
      },
      {
        kind: "novo",
        title: "Abrir a tarefa a partir da roda",
        body: "Clicar num ponto abre a tarefa completa, com descrição, prazo, etiquetas e tudo o resto — a mesma janela do quadro. Clicar no nome de uma tarefa na lista ao lado faz o mesmo. Se tiveres uma tarefa escolhida na bandeja para classificar, o clique continua a servir para a alocar.",
      },
      {
        kind: "melhoria",
        title: "Já se percebe o que cada anel significa",
        body: "Os quatro graus de responsabilidade estavam indicados só por tons mais claros ou mais escuros, o que não se lia. Fica agora um eixo no topo da roda com o nome de cada anel — Executo, Decido com outros, Delego, Acompanho — do mais meu ao menos meu.",
      },
      {
        kind: "melhoria",
        title: "Roda maior",
        body: "A roda passa a ocupar bastante mais espaço e a lista lateral encolheu, que é texto e lê-se bem estreito. Com mais área, os pontos das tarefas ficam mais afastados e os anéis com muitas tarefas respiram.",
      },
    ],
  },
  {
    version: "1.7.1",
    date: "2026-09-08",
    entries: [
      {
        kind: "melhoria",
        title: "Saber que tarefa é cada ponto da roda",
        body: "Passar o rato por um ponto passa a dizer, na linha de estado por baixo da roda, qual é a tarefa: o nome, a área, o anel e o prazo. Antes só se via a contagem da célula, e não havia maneira de identificar um ponto. Continua a funcionar tudo o resto sobre o ponto — clicar filtra, e largar uma tarefa em cima dele classifica na mesma.",
      },
      {
        kind: "melhoria",
        title: "Lista da roda agrupada por área",
        body: "As tarefas já classificadas aparecem agora agrupadas por área, com a cor e a contagem de cada uma, e pela mesma ordem por que as fatias são desenhadas na roda. Dentro de cada área ficam as mais urgentes primeiro. Como a área passou a ser o cabeçalho, cada linha mostra só o anel.",
      },
    ],
  },
  {
    version: "1.7.0",
    date: "2026-09-08",
    entries: [
      {
        kind: "novo",
        title: "Roda de responsabilidade",
        body: "Uma vista nova, na barra lateral. As fatias são as tuas áreas de trabalho e os anéis são o grau de responsabilidade — quanto mais perto do centro, mais a execução depende de ti. Cada tarefa é um ponto, e vê-se de relance onde está a carga e o que está atrasado. Passa o rato por uma célula para saber quantas tarefas tem, e clica para filtrar a lista ao lado.",
      },
      {
        kind: "novo",
        title: "Classificar tarefas arrastando",
        body: "Tudo o que ainda não tem área nem grau fica numa bandeja \"Não classificadas\", ao lado da roda. Arrasta uma tarefa da bandeja para uma célula para a classificar — ou clica na tarefa e depois na célula, se preferires, o que também funciona no telemóvel. Não há nenhuma regra automática a adivinhar por ti: uma tarefa só sai da bandeja quando tu a colocas.",
      },
      {
        kind: "novo",
        title: "Áreas de trabalho",
        body: "Uma secção nova para criar as áreas que dividem a roda, cada uma com o seu nome e cor, e a contagem de tarefas que a usam. A ordem em que aparecem é a ordem por que são desenhadas. Apagar uma área nunca apaga tarefas: as que a usavam voltam simplesmente a ficar por classificar.",
      },
      {
        kind: "correção",
        title: "Arrastar dentro da app já não cria tarefas indesejadas",
        body: "A Flow cria uma tarefa quando se lhe arrasta um email de fora. Só que qualquer arrastamento largado na janela era tratado como tal — incluindo os que começam dentro da própria app. Passou despercebido até agora porque nenhum arrastamento interno chegava a esse ponto. Já só reage a coisas vindas de fora.",
      },
    ],
  },
  {
    version: "1.6.3",
    date: "2026-09-08",
    entries: [
      {
        kind: "correção",
        title: "O brilho das tarefas de hoje estava cortado",
        body: "No quadro, o brilho dourado só aparecia por cima e por baixo do cartão — dos lados era cortado rente ao rebordo. A coluna do quadro tem barra de deslocamento, e isso recortava o brilho nos lados onde o cartão encosta à margem. A coluna passou a ter folga, e o brilho envolve agora o cartão todo.",
      },
      {
        kind: "melhoria",
        title: "Cor da prioridade mais visível",
        body: "O rebordo com a cor da prioridade estava demasiado ténue para se ler de relance. Ficou um tom mais carregado, nas duas vistas e nos dois temas, sem passar a gritar.",
      },
    ],
  },
  {
    version: "1.6.2",
    date: "2026-09-08",
    entries: [
      {
        kind: "melhoria",
        title: "A prioridade vê-se no rebordo da tarefa",
        body: "O rebordo de cada tarefa passa a ter a cor da sua prioridade — vermelho para urgente, laranja para alta, azul para normal — na lista e no quadro. É um tom suave, que se lê ao correr os olhos por uma coluna sem competir com o nome da tarefa. Tarefas de prioridade baixa, que é o que a maioria é, ficam com o cinzento de sempre: só uma prioridade escolhida de propósito se destaca.",
      },
      {
        kind: "melhoria",
        title: "As tarefas de hoje brilham",
        body: "Uma tarefa com data de hoje ganha um brilho dourado à sua volta, nas duas vistas, para saltar à vista no meio das outras. O brilho fica por fora do rebordo, para não tapar a cor da prioridade — uma tarefa urgente para hoje mostra as duas coisas ao mesmo tempo. Assim que a tarefa é concluída, deixa de brilhar.",
      },
    ],
  },
  {
    version: "1.6.1",
    date: "2026-09-04",
    entries: [
      {
        kind: "correção",
        title: "Um \"0\" a mais junto ao nome dos espaços",
        body: "Todos os espaços não cifrados ganharam um \"0\" solto ao lado do nome, na barra lateral, e outro antes do botão \"Filtros\" no quadro — efeito secundário de trazer os espaços cifrados. Já não aparece.",
      },
    ],
  },
  {
    version: "1.6.0",
    date: "2026-09-04",
    entries: [
      {
        kind: "novo",
        title: "Espaços cifrados",
        body: "Ao criar um espaço, há agora a opção \"Cifrado (frase-passe)\". O nome e a descrição das suas tarefas passam a ser cifrados no telemóvel ou computador antes de saírem de lá — o servidor só guarda texto ilegível, e a frase-passe nunca é enviada nem guardada em lado nenhum. Um espaço cifrado começa fechado sempre que a Flow é aberta; introduzir a frase-passe desbloqueia-o para essa sessão, e o botão \"Bloquear\" fecha-o outra vez sem esperar por isso. Não há forma de recuperar uma frase-passe esquecida — é assim que se garante que mais ninguém consegue.",
      },
      {
        kind: "correção",
        title: "Clicar num cartão ou numa linha já não falha",
        body: "Se o rato se mexesse um bocadinho entre carregar e largar — coisa banal num trackpad — o clique era engolido e a tarefa não abria. Dava a sensação de que grande parte do cartão estava morta. A tolerância passou de 5 para 12 pixéis: o clique regista, e arrastar continua a funcionar sem pausa.",
      },
      {
        kind: "correção",
        title: "A base do cartão no quadro voltou a responder",
        body: "A faixa de baixo dos cartões do quadro, onde estão a data e a referência, não reagia a cliques em lado nenhum — cerca de um quarto da altura do cartão. Clicar aí abre agora a tarefa, como no resto do cartão.",
      },
      {
        kind: "melhoria",
        title: "Cartões do quadro mais limpos",
        body: "Os cartões do quadro deixam de mostrar a descrição da tarefa. A descrição continua no detalhe, ao abrir a tarefa.",
      },
      {
        kind: "novo",
        title: "Referência à vista na lista e no quadro",
        body: "A referência de uma tarefa — o assunto do email ou a ligação — deixa de estar escondida no detalhe. Aparece agora na própria linha da lista e no cartão do quadro, discreta: só se mostra quando se passa o rato por cima. No telemóvel, onde não há rato, está sempre visível.",
      },
      {
        kind: "novo",
        title: "Clicar na referência abre ou copia",
        body: "Se a referência for um endereço, clicar abre-o num separador novo do browser. Se for outro texto, como o assunto de um email, clicar copia-o para a área de transferência — pronto a colar na pesquisa do correio. Nomes de ficheiro como \"fatura.pdf\" são tratados como texto, não como endereços.",
      },
      {
        kind: "correção",
        title: "Copiar a referência já funciona na rede local",
        body: "O botão de copiar no detalhe da tarefa não fazia nada quando a Flow era aberta pelo endereço da rede local. Passa a funcionar nos dois casos.",
      },
    ],
  },
  {
    version: "1.4.3",
    date: "2026-09-04",
    entries: [
      {
        kind: "melhoria",
        title: "Texto com o aspeto do sistema",
        body: "A Flow deixa de carregar um tipo de letra próprio e passa a usar o do sistema — San Francisco no Mac e no iPhone, Segoe UI no Windows. É o mesmo que aplicações como o Todoist fazem: o sistema ajusta o desenho das letras ao tamanho a que estão a ser lidas, o que dá um texto mais nítido nos tamanhos pequenos e igual ao do resto do aparelho. Também deixa de haver aquele salto do texto ao abrir a app, e os emojis nos nomes das tarefas passam a ter um tipo de letra definido.",
      },
      {
        kind: "bastidores",
        title: "Menos 139 KB para carregar",
        body: "Com o tipo de letra do sistema, deixam de ser transferidos os quatro ficheiros de fonte que a Flow trazia. A app abre com menos peso, o que se nota sobretudo no telemóvel.",
      },
    ],
  },
  {
    version: "1.4.2",
    date: "2026-09-03",
    entries: [
      {
        kind: "melhoria",
        title: "Aviso claro ao arrastar do Outlook novo",
        body: "O Outlook novo do Windows não deixa arrastar o conteúdo de um email para fora dele — a Flow não recebe texto nenhum. Em vez do aviso genérico, diz-se agora isso mesmo, com as alternativas que funcionam: arrastar do Outlook na Web, ou gravar o email como .eml e arrastar o ficheiro.",
      },
      {
        kind: "melhoria",
        title: "Nomes das tarefas menos carregados",
        body: "O nome das tarefas — na lista, no quadro e ao abrir o detalhe — estava a negrito e com as linhas apertadas, o que dava um ar denso. Passa a peso normal, com mais espaço entre linhas, e o título do detalhe perde o aperto entre letras.",
      },
    ],
  },
  {
    version: "1.4.1",
    date: "2026-09-03",
    entries: [
      {
        kind: "melhoria",
        title: "Referência ao criar uma tarefa",
        body: "O campo Referência já existia ao abrir uma tarefa, mas só dava para preencher depois de a criar. Agora a caixa de criar tarefa também tem o chip Referência, ao lado da Data e da Etiqueta.",
      },
      {
        kind: "melhoria",
        title: "Concluídas agrupadas e escondidas",
        body: "Tanto na lista como no quadro, as tarefas concluídas ficam agora reunidas à parte, fechadas por omissão — um clique no cabeçalho “Concluídas” mostra-as. No quadro isto vale por coluna, para não haver tarefas feitas a ocupar espaço entre as que ainda estão por fazer.",
      },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-08-15",
    entries: [
      {
        kind: "novo",
        title: "Arrastar tarefas na vista de lista",
        body: "A ordenação “Manual (Arrastar)” estava lá desde sempre, e era a que vinha por omissão — mas arrastar só funcionava no quadro. Agora funciona também na lista: pega numa tarefa pela sua linha e larga onde quiseres, incluindo noutra secção, que a tarefa muda de secção com o movimento. As concluídas não se arrastam, e com outra ordenação escolhida o arrastamento fica desligado, porque a posição passaria a ser decidida pela ordenação e não por ti.",
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-08-15",
    entries: [
      {
        kind: "novo",
        title: "A Flow passou a ter versões",
        body: "Cada conjunto de alterações que vai para o ar ganha um número. O menu da tua conta mostra a versão que estás a usar, e esta página passa a estar organizada por versão em vez de por dia. O número diz o peso do que mudou: o do meio sobe quando aparece algo novo, o último quando são só correções e acabamentos.",
      },
      {
        kind: "melhoria",
        title: "Barra lateral mais curta",
        body: "Definições e Administração saíram da barra lateral — estavam nos dois sítios desde que o menu da conta apareceu. A barra fica para onde se trabalha: Entrada, Hoje, Diretório, Etiquetas e os espaços.",
      },
    ],
  },
  {
    version: "1.2.1",
    date: "2026-08-15",
    entries: [
      {
        kind: "correção",
        title: "No telemóvel já se vê o que interessa",
        body: "As datas das tarefas estavam escondidas em ecrãs estreitos — era preciso abrir cada uma para saber se estava atrasada, o que tornava inútil o realce dos atrasos. E a barra do quadro transbordava, com o botão de ordenar cortado fora do ecrã.",
      },
      {
        kind: "correção",
        title: "Uma tarefa nova no quadro pode ser cancelada",
        body: "Depois de escrever um título, não havia saída: não existia botão para desistir e clicar fora não fazia nada. Agora há Cancelar, e clicar fora ou premir Esc fecha. Já agora, o botão passou a dizer “Adicionar tarefa” em vez de “cartão”, como no resto da aplicação.",
      },
      {
        kind: "correção",
        title: "A Administração mostrava o mesmo utilizador duas vezes",
        body: "O administrador aparecia numa linha fixa e outra vez na lista, com uma contagem que só via a segunda. Passa a aparecer uma vez, e a contagem bate certo.",
      },
      {
        kind: "melhoria",
        title: "Um título por ecrã",
        body: "Definições, Diretório, Etiquetas e Administração repetiam o nome do ecrã na barra e logo abaixo. Fica só o da barra, como já acontecia nas listas.",
      },
      {
        kind: "melhoria",
        title: "Saber quanto se usa antes de apagar",
        body: "Cada etiqueta mostra em quantas tarefas está, e cada contacto quantas tarefas abertas tem. Também: terminar sessão deixou de viver numa “Zona de Perigo” a vermelho, o nome do espaço já não aparece cortado na barra lateral, e a gaveta fecha com Esc.",
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-08-14",
    entries: [
      {
        kind: "novo",
        title: "Campo Referência",
        body: "Cada tarefa passa a ter uma Referência, logo acima da descrição: o assunto do email, um link, o que ligar a tarefa à sua origem. Tem um botão para copiar o conteúdo a qualquer momento, e um email arrastado para a app preenche-o com o seu assunto.",
      },
      {
        kind: "correção",
        title: "A Entrada é um espaço com nome",
        body: "As tarefas que estão na Entrada mostravam “Desconhecido” no campo Espaço, porque a Entrada não é uma lista como as outras por dentro. Agora diz “Entrada”, e pode ser escolhida como destino.",
      },
      {
        kind: "melhoria",
        title: "Clicar fora fecha o detalhe da tarefa",
        body: "Na vista de lista, o painel de detalhe só fechava pelo botão. Agora fecha ao clicar em qualquer lado fora dele, ou com Esc — como já acontecia no quadro.",
      },
    ],
  },
  {
    version: "1.1.2",
    date: "2026-08-14",
    entries: [
      {
        kind: "correção",
        title: "As datas voltaram ao português",
        body: "Os chips diziam “12 AUG” ao lado de “ONTEM”, porque só o calendário estava traduzido. Agora é tudo pt-PT: “12 AGO”, “12 ago 2026”.",
      },
      {
        kind: "correção",
        title: "A lista já não diz que está vazia enquanto carrega",
        body: "Ao entrar num espaço ou mudar de vista, a lista afirmava “Sem tarefas pendentes” durante o tempo do primeiro pedido. Passa a mostrar o contorno das linhas até haver resposta.",
      },
      {
        kind: "correção",
        title: "A linha inteira abre a tarefa",
        body: "Clicar do meio para a direita — em cima das etiquetas ou da data — não fazia nada. Agora qualquer ponto da linha abre.",
      },
      {
        kind: "melhoria",
        title: "A lista mostra as secções do quadro",
        body: "O mesmo espaço tinha secções no quadro e uma lista plana na vista de lista. As tarefas passam a aparecer agrupadas nos dois sítios.",
      },
      {
        kind: "melhoria",
        title: "Menos repetição no ecrã",
        body: "Saiu a bandeirinha de prioridade das linhas e dos cartões — o círculo de concluir já tem a cor da prioridade. O nome do espaço deixou de aparecer duas vezes, o painel de detalhe já não tem uma coluna vazia, e a página deixou de saltar ao abrir uma tarefa.",
      },
    ],
  },
  {
    version: "1.1.1",
    date: "2026-08-14",
    entries: [
      {
        kind: "melhoria",
        title: "Dois acertos no aspeto",
        body: "A linha do tempo desta página tinha um fio que desaparecia no tema escuro — agora cada ligação nasce da cor da entrada e desvanece até à seguinte. E o botão de entrar deixou de ser uma mancha branca a competir com a marca: passou ao azul do logótipo.",
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-08-13",
    entries: [
      {
        kind: "novo",
        title: "Esta página",
        body: "A partir de hoje, tudo o que muda na Flow fica registado aqui — o que é novo, o que melhorou e o que estava partido.",
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-08-12",
    entries: [
      {
        kind: "novo",
        title: "Espaços de trabalho: mudar o nome e eliminar",
        body: "Cada espaço na barra lateral tem agora um menu próprio. Ao eliminar, escolhe o que acontece às tarefas: passam para a Entrada ou vão com ele.",
      },
      {
        kind: "correção",
        title: "Eliminar um espaço já não deixa tarefas presas",
        body: "Antes apagava-se apenas o espaço e as tarefas ficavam sem casa: invisíveis na aplicação, mas ainda a aparecer na pesquisa. Agora o conteúdo é sempre tratado primeiro.",
      },
      {
        kind: "melhoria",
        title: "Cartões do quadro mais limpos",
        body: "Saiu o botão de atribuir pessoa que ocupava o canto de cada cartão. A atribuição continua a um clique, dentro da tarefa.",
      },
      {
        kind: "novo",
        title: "Emails do Outlook sem o passo do meio",
        body: "Arrastar uma mensagem diretamente do Outlook passa a criar a tarefa, com assunto, remetente e corpo. Já não é preciso guardar o .eml primeiro.",
      },
      {
        kind: "correção",
        title: "Arrastar emails deixou de falhar em silêncio",
        body: "Se o remetente ainda não estivesse no diretório — quase sempre — a tarefa nunca chegava a ser criada, e nada o dizia. Agora funciona, e qualquer falha aparece no ecrã.",
      },
      {
        kind: "novo",
        title: "Secções do quadro: mudar o nome e eliminar",
        body: "O menu no cabeçalho de cada coluna deixou de ser decorativo.",
      },
      {
        kind: "correção",
        title: "Tarefas já não desaparecem ao eliminar uma secção",
        body: "Ficavam agarradas a uma coluna que já não existia e sumiam do quadro. Passam para “Sem Secção” — eliminar uma coluna nunca apaga trabalho.",
      },
      {
        kind: "melhoria",
        title: "Datas que se leem de relance",
        body: "Atrasadas a vermelho, hoje a azul, e “Ontem”, “Hoje” e “Amanhã” por extenso. Uma tarefa concluída nunca aparece como atrasada.",
      },
      {
        kind: "novo",
        title: "Menu de conta",
        body: "O avatar no canto superior direito abre a conta: definições, tema claro/escuro e terminar sessão.",
      },
      {
        kind: "novo",
        title: "Página de entrada",
        body: "A Flow passou a ter uma cara pública, em vez de receber quem chega apenas com um formulário de início de sessão.",
      },
      {
        kind: "bastidores",
        title: "Cópias de segurança automáticas",
        body: "A base de dados passa a ser copiada todas as noites, com verificação de integridade e histórico dos últimos 14 dias. O restauro foi testado, não só a escrita.",
      },
      {
        kind: "novo",
        title: "Pesquisa em toda a aplicação",
        body: "⌘K (ou Ctrl+K) procura em títulos e descrições, ignora acentos e navega com as setas.",
      },
      {
        kind: "novo",
        title: "Calendário para escolher datas",
        body: "O campo de data era só enfeite. Agora abre um calendário, com atalhos para hoje e para remover a data.",
      },
      {
        kind: "melhoria",
        title: "Criar tarefas sem fricção",
        body: "Enter guarda e deixa o campo pronto para a seguinte, a tecla “n” abre o compositor, e a descrição, a data e as etiquetas do formulário passaram a funcionar. No quadro, a janela do browser deu lugar a um cartão que se escreve no sítio.",
      },
      {
        kind: "correção",
        title: "O que se escreve fica escrito",
        body: "Apagar uma descrição não gravava, e um texto demorado a escrever podia ser substituído pela versão antiga enquanto se escrevia.",
      },
      {
        kind: "melhoria",
        title: "Tipografia coerente",
        body: "Os tamanhos de texto passaram a seguir uma escala única em toda a aplicação. O detalhe de uma tarefa é agora o mesmo componente na lista e no quadro, em vez de duas cópias que tinham divergido.",
      },
    ],
  },
];

/** What the account menu shows. */
export const APP_VERSION = RELEASES[0].version;

/** Every entry, newest first — for counting and for the distribution bar. */
export const ALL_ENTRIES: ChangeEntry[] = RELEASES.flatMap((r) => r.entries);
