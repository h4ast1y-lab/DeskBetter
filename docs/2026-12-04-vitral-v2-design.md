# Vitral v2: design

Data: 04/12/2026 · Situação: aguardando aprovação do usuário

## 1. Intenção

O Vitral substitui o **iTop Easy Desktop** no PC do próprio usuário. Ele quer sair do iTop por dois motivos: as **propagandas** e a **personalização limitada** a quem paga um plano mais caro. O objetivo maior é deixar o Windows **personalizável como um Linux**: trocar o visual inteiro (papel de parede, widgets, cores, caixas, barra) com um clique, por meio de **temas completos**.

O app é **só para ele**. Não será distribuído.

A referência visual é a imagem enviada no início da conversa: painel de vidro com relógio, calendário, saudação, galeria e player, barra lateral de sites e uma dock de vidro embaixo.

### O que o protótipo (v1) ensinou

O v1 foi feito em Electron, comandando o Wallpaper Engine e o Rainmeter. Funcionou: aplica papel de parede e widgets e troca de tema. Ao usá-lo, o usuário apontou três faltas:

1. **Caixas para organizar os ícones**, como as do iTop ("Pastas", "Coisas", "Programas"), para os aplicativos não ficarem soltos na área de trabalho.
2. **A barra de tarefas do Windows continua lá, com cara de Windows.** Ele quer que vire uma dock de vidro.
3. **O vidro não é vidro de verdade.** Ele quer desfoque real do fundo. O Rainmeter não oferece isso.

## 2. Objetivos

- **Temas completos:** um tema define papel de parede, cores, nome do usuário, atalhos de sites, quais widgets aparecem e o visual das caixas. Aplicar troca tudo de uma vez.
- **Papel de parede pelo Wallpaper Engine**, como no v1 (lista a biblioteca com miniaturas e aplica pela linha de comando `-control openWallpaper`).
- **Widgets desenhados pelo próprio Vitral**, com **vidro desfocado de verdade** (efeito acrílico do Windows): painel, barra lateral de sites, relógio e data, calendário, saudação, galeria e player de música.
- **Caixas que organizam os ícones da área de trabalho**, conforme a seção 6.
- **Barra de tarefas como dock de vidro**, usando Windhawk e o módulo *Windows 11 Taskbar Styler*, conforme a seção 7.
- **App na bandeja:** fechar a janela não encerra o Vitral. O ícone da bandeja abre o app, troca de tema e sai.

## 3. Fora do escopo

- Distribuir para outras pessoas (instalador, atualização automática, outros idiomas).
- Organizar as janelas lado a lado, no estilo dos gerenciadores de janelas do Linux. Fica para depois.
- **Efeito de água / refração** nos widgets. O Windows só entrega desfoque pronto para janelas e não deixa um programa ler em tempo real os pixels atrás dele. Refração só seria possível desenhando os widgets dentro do próprio papel de parede, o que tiraria o uso livre da biblioteca do Wallpaper Engine. O usuário aceitou ficar só com o desfoque.
- **Segundo monitor.** O Vitral atua apenas no monitor principal; o secundário (1366×768, à esquerda) fica como está. *(Decisão do Claude.)*
- **Dock própria do Vitral.** A dock do v1 sai; quem faz esse papel é a barra do Windows estilizada.

## 4. Anti-objetivos: o que seria um fracasso mesmo funcionando

- **Perder ou mover arquivos.** As caixas só organizam e nunca movem, renomeiam ou apagam nada por conta própria.
- **Ficar sem acesso aos ícones.** Se o Vitral fechar ou travar, os ícones da área de trabalho precisam voltar a aparecer.
- **Propaganda, recurso trancado, conta ou internet obrigatória.** A única exceção é baixar os ícones dos sites, uma vez, com cache.
- **Pesar no PC.** O custo de memória precisa ser medido e informado ao usuário (meta: abaixo de ~400 MB somando todos os processos do Vitral).
- **Brigar com o uso normal do Windows.** Os widgets não podem roubar foco, cobrir janelas nem sumir de forma estranha.

## 5. Restrições e ambiente

- Windows 11 Pro (build 26300), tela principal 1920×1080 a 100%, secundária 1366×768 em X negativo.
- Node 24 e Electron 45 já instalados. O v1 fica numa pasta que o app do Claude criou para esta sessão (`vitral/`). O v2 evolui o mesmo código.
- Wallpaper Engine 2.8 instalado via Steam. A biblioteca está em `steamapps/common/wallpaper_engine/projects` e `steamapps/workshop/content/431960`.
- O Rainmeter 4.5 está instalado, mas o v2 deixa de usá-lo para os widgets. O layout antigo do usuário está guardado como "Antes do Vitral".
- O desfoque do Windows exige "Efeitos de transparência" ligado, e o Windows o desliga no modo Economia de energia. Nesse caso o app deve cair para um vidro sem desfoque, não para algo quebrado.
- Itens da área de trabalho vêm de **duas pastas**: `%USERPROFILE%\Desktop` e `C:\Users\Public\Desktop`. A **Lixeira** deve aparecer como item.
- O iTop Easy Desktop continua instalado e rodando, com caixas próprias no topo da tela. Ele precisa ser fechado (e tirado da inicialização) quando o v2 entrar em uso, com o OK do usuário.

## 6. Caixas (decidido com o usuário)

- **As caixas só organizam.** Os arquivos continuam nas pastas da área de trabalho, e o Vitral guarda numa lista qual item está em qual caixa.
- **O Vitral esconde os ícones normais do Windows** e desenha todos os itens dentro das caixas.
- **A caixa "Novos" recebe sozinha** tudo o que aparecer na área de trabalho e ainda não estiver em nenhuma caixa: downloads, atalhos de programas recém-instalados etc.
- **As caixas ficam no alto da tela**, como as do iTop hoje. Fechadas, mostram só uma barra com o nome; um clique no título abre e fecha.
- **Arrastar** move ícones entre caixas. É possível criar, renomear e apagar caixas. Apagar uma caixa manda os ícones dela para "Novos" e não apaga arquivos.
- **Clique duplo abre o item.**
- **A organização é a mesma em todos os temas.** O tema muda só cores e vidro.
- **Ao sair do Vitral, os ícones do Windows voltam a aparecer.**
- Vidro com desfoque real, igual ao dos widgets.

Decisões do Claude dentro deste escopo:
- **Primeira organização:** tentar importar a organização atual das caixas do iTop, se o formato dele for legível. Se não for, tudo começa em "Novos".
- **Menu do botão direito num item:** Abrir, Mostrar no Explorador, Mover para a Lixeira (com confirmação) e Tirar da caixa (volta para "Novos"). Não se tenta reproduzir o menu completo do Windows.
- **Proteção contra travamento:** um processo vigia pequeno e separado devolve os ícones do Windows se o Vitral morrer sem sair direito. Se nem isso funcionar, o caminho manual (botão direito na área de trabalho → Exibir → Mostrar ícones) fica explicado no README.
- **Arquivo apagado ou renomeado fora do Vitral:** some da caixa (apagado) ou continua na mesma caixa (renomeado, quando dá para detectar; senão cai em "Novos").
- **As caixas ficam sempre ligadas enquanto o Vitral roda**, em qualquer tema. A bandeja tem a opção "Mostrar ícones do Windows" para desligá-las temporariamente.
- **Caixa aberta fica por cima dos widgets**, já que é temporária. Fechada, a barrinha não cobre nenhum widget.
- O menu normal do Windows no espaço vazio da área de trabalho continua funcionando (Novo → Pasta etc.). O que for criado cai em "Novos".

## 7. Barra de tarefas (decidido com o usuário)

- **A barra do Windows continua existindo**, porque preserva a lista de janelas abertas. Ela vira uma **ilha de vidro centralizada** com os ícones do meio.
- Ferramenta: **Windhawk** (gratuito, código aberto, sem propaganda) com o módulo **Windows 11 Taskbar Styler**. Começa pelo tema **FrostyGlass** (base DockLike com desfoque) e compara com o **LiquidGlass**; o usuário escolhe vendo os dois.
- **"Só os ícones do meio":** a área do relógio e dos ícones do canto direito fica escondida e aparece ao passar o mouse, com o módulo *Taskbar tray auto-hide (show on hover)*, que o FrostyGlass recomenda. As partes vazias da barra deixam o clique passar para a área de trabalho.
- **A instalação do Windhawk e dos módulos** é feita com o OK do usuário no momento, porque altera o comportamento do Explorador do Windows.
- **Cor da barra por tema:** o Windhawk guarda as configurações em `HKLM\SOFTWARE\Windhawk\Engine\Mods\<mod>\Settings`, e escrever ali exige permissão de administrador, ou seja, uma janela do UAC a cada troca de tema. No v2 a barra tem **um estilo fixo e neutro**, que combina com todos os temas; a cor por tema fica para depois. *(Decisão do Claude.)*

## 8. Vidro e widgets

- Os widgets do v1 continuam: **painel, barra lateral de sites, relógio e data, calendário, saudação, galeria, player**. Mesmas posições de referência (tela 1920×1080), mesmas opções no tema (ligar e desligar cada um).
- O vidro é o **efeito acrílico do Windows** aplicado a janelas do Vitral presas à área de trabalho, desfocando o papel de parede do Wallpaper Engine atrás delas.
- **Onde há desfoque (decidido com o usuário):** o **painel grande não desfoca**; é só uma película levemente colorida, como no v1, para a personagem do centro do papel de parede continuar nítida. O desfoque de verdade fica nos **cartões**: relógio, calendário, saudação, galeria, player, barra lateral e caixas.
- **Cantos:** com desfoque ligado, o Windows só arredonda cantos com raio pequeno (~8 px). O design pede cantos bem redondos (24–38 px). Antes de tudo, um **teste técnico** (seção 10, etapa 0) verifica se dá para ter cantos grandes recortando a janela. **Se não der, fica o desfoque com os cantos pequenos do Windows** (decidido com o usuário: desfoque vale mais que cantos redondos).
- O **player** passa a ler a música direto do Vitral (sem o servidor local que existia para o Rainmeter) e mantém os botões voltar, tocar/pausar e avançar.
- **Rainmeter nos temas:** o campo "usar um layout do Rainmeter" continua existindo, para o tema "Como era antes" poder voltar ao layout antigo. Nos temas do Vitral, ele fica desligado e o Vitral descarrega os próprios widgets antigos do Rainmeter. *(Decisão do Claude.)*

## 9. Abordagens consideradas

| Abordagem | Como | Por que sim / por que não |
|---|---|---|
| **1. Tudo no Vitral (escolhida)** | Electron desenha widgets e caixas em janelas presas à área de trabalho, com acrílico do Windows | Visual único e consistente, CSS e animações livres, arrastar arquivos e ícones reais já vêm prontos, controle total das janelas para tentar os cantos grandes. Custa mais memória e reescreve os widgets do v1. |
| 2. Widgets no Rainmeter + caixas no Vitral | Rainmeter com o plugin FrostedGlass; caixas em Electron | Leve e aproveita o v1, mas são duas fontes de vidro difíceis de igualar, e os cantos do FrostedGlass ficam presos ao raio pequeno do Windows. |
| 3. Tudo no Rainmeter (descartada) | — | Não arrasta arquivos nem mostra os ícones reais direito; as caixas ficariam ruins. |

O usuário escolheu a **1**. Também escolheu o caminho **B** para a barra (estilizar a do Windows em vez de removê-la) e o **A** para as caixas (só organizar, sem mover arquivos).

## 10. Ordem de construção

0. **Teste técnico do vidro (descartável):** uma janela Electron com acrílico sobre o Wallpaper Engine. Verifica: (a) o desfoque aparece sobre o papel de parede animado; (b) dá para ter cantos grandes; (c) a janela fica atrás das outras, não rouba foco e sobrevive ao Win+D; (d) deixa o clique passar onde for preciso; (e) quanto de memória gastam 8–10 janelas dessas. O resultado decide os detalhes do resto.
1. Camada de janelas de área de trabalho reutilizável (posição, ficar atrás, acrílico, recorte dos cantos).
2. Widgets migrados do Rainmeter para essa camada. O Vitral desativa os próprios widgets antigos do Rainmeter.
3. Caixas: esconder e mostrar os ícones do Windows, ler as duas pastas da área de trabalho, caixa "Novos", arrastar, abrir, menu, vigia contra travamento, importar do iTop.
4. Barra de tarefas: instalar Windhawk e módulos (com OK), aplicar FrostyGlass e comparar com LiquidGlass.
5. Editor de temas atualizado: aba Caixas (aparência), sem a aba Dock, prévia ajustada.
6. Fechar o iTop e tirá-lo da inicialização (com OK).

## 11. Deixado para quem constrói

- Como prender as janelas à área de trabalho e manter a ordem certa (chamadas nativas via FFI, por exemplo `koffi`, ou um pequeno programa auxiliar).
- Como esconder e mostrar os ícones do Windows (mensagem para o `SHELLDLL_DefView` ou o valor `HideIcons` do registro).
- Como detectar itens novos (vigiar as duas pastas) e o formato da lista de caixas.
- Quantas janelas e processos usar para caber na meta de memória.
- Como extrair ícones grandes e nítidos dos arquivos e atalhos.

## 12. Perguntas que surgiram na revisão (respondidas)

1. **Painel grande e personagem do meio:** com desfoque, a personagem ficaria borrada atrás do painel. → **Painel sem desfoque, só levemente colorido; desfoque nos cartões.**
2. **Se não der para ter cantos grandes com desfoque:** → **Desfoque com cantos pequenos.**
