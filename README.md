# Vitral

Personaliza a área de trabalho do Windows 11 com temas completos. Um tema junta:

- **papel de parede**, aplicado pelo Wallpaper Engine;
- **widgets de vidro** desenhados pelo próprio Vitral (relógio, calendário, saudação, galeria, player de música e barra de sites), com desfoque de verdade;
- **cores**, **tamanho dos ícones das caixas** e **onde fica cada widget e de que tamanho**.

As **caixas** de vidro, no alto da tela, organizam os ícones da área de trabalho (substituem o iTop Easy Desktop). O calendário abre uma **agenda** com tarefas, lembretes e notas, e a saudação mostra o **seu nome e a sua foto**. A **barra de tarefas** vira uma dock de vidro pelo Windhawk (veja abaixo).

## Abrir

O Vitral abre sozinho quando você entra na conta, só na bandeja (perto do relógio), sem a janela do editor. Para abrir (ou reabrir se você tiver fechado pelo **Sair**), dê dois cliques em **`Vitral.exe`** (ou rode `npm start` na pasta do projeto):

- Se o Vitral já estiver rodando na bandeja, `Vitral.exe` traz a janela do editor para frente.
- Se o Vitral estiver fechado, `Vitral.exe` inicia o app novamente.

## Instalar em outro PC (`VitralSetup.exe`)

Para baixar todo o Vitral do GitHub e instalar as dependências automaticamente (inclusive o Node.js portátil, se não houver Node.js ≥ 22 no PC), execute **`VitralSetup.exe`**. Ele baixa o repositório `h4ast1y-lab/DeskBetter`, instala `electron` e `koffi`, grava `Vitral.exe` e cria os atalhos na Área de Trabalho e no Menu Iniciar.

Para recompilar os executáveis a partir do código-fonte em `installer/`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\installer\build.ps1
```

Clique com o botão direito no ícone da bandeja para:

- **Abrir o Vitral**: o editor de temas (abas Geral, Papel de parede, Cores, Widgets, Atalhos, Caixas, Arrumar e Perfil);
- **Aplicar tema**;
- **Mostrar ícones do Windows**: desliga as caixas e mostra os ícones normais (a organização continua guardada);
- **Iniciar com o Windows**: liga ou desliga o atalho de início;
- **Sair**.

## Papel de parede

- A aba **Papel de parede** mostra tudo o que está no Wallpaper Engine: os seus projetos, os do Workshop, os que vêm com ele e também os **vídeos e imagens do seu computador** que você abriu nele (**Abrir papel de parede** → **Abrir do arquivo**). Esses aparecem primeiro, marcados como **vídeo** ou **imagem**; passe o mouse para ver o caminho do arquivo.
- O Vitral lê essa lista no `config.json` do Wallpaper Engine (`localfiles`). Um arquivo que você acabou de pôr lá aparece quando você volta para a janela do Vitral; um que foi apagado do computador some da lista.
- A prévia de um vídeo é o mesmo quadro que o Explorador mostra na miniatura. Imagens grandes também ganham uma prévia menor, para o editor não ficar lento.

## Caixas

- As caixas **só organizam**: nunca movem, renomeiam ou apagam arquivos sozinhas. "Mover para a Lixeira" sempre pergunta antes.
- Mostram o que está em `%USERPROFILE%\Desktop`, em `C:\Users\Public\Desktop` e a Lixeira. Arquivo novo cai em **Novos**.
- Botão direito num ícone: Abrir, Mostrar no Explorador, Mover para a Lixeira…, Tirar da caixa. No título da caixa: Renomear…, Nova caixa…, Apagar caixa… (os itens voltam para Novos).
- Na primeira vez, o Vitral copiou a organização do iTop (Programas, Pastas e Coisas).
- Os ícones são os mesmos que o Explorador mostra, em até 256 px (o do programa, o escolhido no atalho, o da pasta, a miniatura de uma foto). Um ícone que só existe pequeno (como o de muitos jogos da Steam) é ampliado para o tamanho da caixa. Enquanto o ícone não chega, ou se o Windows não tiver um, aparece a inicial do nome.
- O **tamanho dos ícones** é do tema: na aba **Caixas**, de 32 a 96 px (as marcas Pequeno, Médio e Grande são os tamanhos antigos). Ao lado aparece uma amostra no tamanho escolhido.
- Se o Vitral fechar ou travar, os ícones normais do Windows voltam em até 3 segundos (um processo à parte, o "vigia", cuida disso).

## Arrumar (lugar e tamanho dos widgets)

- Na aba **Arrumar** do editor, a prévia mostra a tela inteira. Clique num widget ou numa caixa para selecionar.
- **Lugar**: arraste o widget. Ele encaixa nas bordas e no meio dos outros widgets e da tela, com uma linha-guia (segure **Alt** para soltar sem encaixar). Nunca fica atrás da barra de tarefas nem fora da tela.
- **Tamanho**: arraste o círculo do canto, ou use a barra **Tamanho**, de 60% a 150%. O conteúdo cresce junto (letras, ícones, cantos). A barra **Tamanho de todos os elementos** muda tudo de uma vez.
- **Teclado**: com um elemento selecionado, as setas movem 5 px (com Shift, 25 px), **+** e **−** mudam o tamanho e **Esc** tira a seleção.
- As caixas ficam sempre no topo, à direita: só o tamanho delas muda, e elas se rearrumam em linhas se não couberem.
- **Voltar ao padrão** desfaz o elemento selecionado; **Lugares originais** e **Tamanhos originais** desfazem tudo.
- Fica guardado no tema (`desktopSizes` e `widgetPositions`). Use **Aplicar tema** para levar para a área de trabalho.

## Perfil (nome e foto)

- Na aba **Perfil** do editor (ou clicando no seu nome na saudação da área de trabalho) você escolhe o nome e a foto.
- A foto é recortada ali mesmo: arraste para enquadrar e use a rodinha do mouse para aproximar. Sem foto, aparece a inicial do nome.
- Vale para todos os temas e muda na hora, sem precisar aplicar o tema.

## Agenda

- Clique no calendário para abrir a agenda: o painel de vidro cresce, o calendário ocupa o espaço e o resto da tela escurece.
- Navegue com as setas, o botão **Hoje**, a rodinha do mouse ou o teclado (setas, PageUp/PageDown, Shift para pular ano, Home). Clique no mês ou no ano para ver o ano inteiro.
- Em cada dia: **tarefas** (com caixinha de feito), **lembretes** (com horário) e **notas**, que podem repetir toda semana, todo mês ou todo ano. O dia também pode ganhar uma cor.
- Lembretes viram um aviso do Windows na hora marcada; clicar nele abre o dia. Se o Vitral estava fechado, o aviso ainda aparece até 6 horas depois, marcado como atrasado.
- Os dias com algo marcado ganham um pontinho no calendário pequeno.
- Para fechar: **X**, clique fora, Esc ou clique em outra janela.

## Barra de tarefas (Windhawk)

Instalado em 04/12/2026:

- **Windhawk 1.7.3**, pelo winget (`RamenSoftware.Windhawk`, do site oficial windhawk.net);
- módulos do Windhawk:
  - **Windows 11 Taskbar Styler**: tema **LiquidGlass** (a alternativa comparada é o FrostyGlass) e **Click-through taskbar** ligado, para o clique passar pelas partes vazias da barra;
  - **Taskbar tray auto-hide (show on hover)**: o relógio e os ícones da direita aparecem ao passar o mouse;
  - **Taskbar height and icon size**: barra de 52 px e ícones de 32 px;
  - **Taskbar tray system icon tweaks**: instalado sem esconder nada (dá para esconder volume, rede etc. nas configurações dele).

Para desfazer: abra o Windhawk e desligue ou remova cada módulo. Para tirar o Windhawk inteiro:

```powershell
winget uninstall RamenSoftware.Windhawk
```

## Voltar ao estado anterior

| O que mudou | Como voltar |
|---|---|
| Widgets e papel de parede | aplique o tema **Como era antes** (volta para o seu layout antigo do Rainmeter) |
| Ícones da área de trabalho | bandeja → **Mostrar ícones do Windows**, ou **Sair** do Vitral |
| Início com o Windows | bandeja → desmarque **Iniciar com o Windows** (apaga o atalho `Vitral.lnk`) |
| iTop fora do início | o serviço do iTop está em Manual. Para voltar, num PowerShell como administrador: `Set-Service iTopEasyDesktopService -StartupType Automatic; Start-Service iTopEasyDesktopService` |
| Barra de tarefas | veja a seção acima |

Com "Efeitos de transparência" desligado nas Configurações do Windows (ou no modo Economia de energia), os cartões ficam com fundo colorido translúcido, sem desfoque.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Temas | `themes/*.json` (um arquivo por tema) |
| Configurações do app | `%APPDATA%\vitral\settings.json` |
| Caixas e posição de cada ícone | `%APPDATA%\vitral\boxes.json` |
| Tarefas, lembretes e notas | `%APPDATA%\vitral\agenda.json` |
| Foto do perfil | `%APPDATA%\vitral\perfil\` (o nome fica em `settings.json`) |
| Ícones de sites baixados | `%APPDATA%\vitral\icon-cache\` |
| Prévias dos vídeos e imagens do computador | `%APPDATA%\vitral\icon-cache\wallpapers\` (um JPG por arquivo; pode apagar, elas são refeitas) |
| Ícones dos itens das caixas | `%APPDATA%\vitral\icon-cache\items\` (um PNG por item; pode apagar, eles são refeitos) |
| Aviso de "ícones escondidos" | `%APPDATA%\vitral\icones-escondidos.flag` (o vigia usa para devolver os ícones) |
| Atalho de início | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Vitral.lnk` |
| Seu layout antigo do Rainmeter | `%APPDATA%\Rainmeter\Layouts\Antes do Vitral` |
| Dados do iTop (intactos) | `%LOCALAPPDATA%\iTop Easy Desktop\` |

## Arquivos do app

- `main.js`: bandeja, editor, menus das caixas e início com o Windows
- `ui/desktopLayout.js`: a geometria da área de trabalho (lugar e tamanho de cada cartão e caixa, encaixe), a mesma no app e na prévia do editor; `src/desktop/layout.js` só a reexporta
- `src/desktop/`: cartões de vidro (`surface`, `glass`), caixas (`boxes`, `boxStore`, `boxService`, `items`, `itemIcons`, `iconPixels`), importação do iTop (`itopImport`) e proteção dos ícones (`iconsGuard`)
- `src/watchdog.js`: o vigia que devolve os ícones se o Vitral cair
- `src/startup.js`: o atalho de início com o Windows
- `src/agenda.js`: tarefas, lembretes e notas (repetições, avisos); `src/profile.js`: nome e foto do perfil
- `ui/desktop/agenda.mjs` e `agenda.css`: a agenda grande e a animação de abrir e fechar
- `src/native/win32.js`: chamadas ao Windows (koffi); `src/native/shellImage.js`: ícones e miniaturas como o Explorador mostra
- `src/apply.js`, `src/themes.js`, `src/wallpaperEngine.js`, `src/rainmeter.js`: temas e integrações; `src/wallpaperPreview.js`: prévias dos vídeos e imagens do computador
- `src/media.ps1` e `src/media.js`: leem o que está tocando pelos controles de mídia do Windows
- `ui/`: o editor; `ui/desktop/`: a janela anfitriã e os widgets
- `tools/`: scripts de conferência (janelas, ordem, captura da área de trabalho)
- `installer/`: código-fonte do `Vitral.exe` (`VitralLauncher.cs`), do `VitralSetup.exe` (`VitralSetup.cs`) e script de compilação (`build.ps1`)

## Testes

```powershell
npm test
```
