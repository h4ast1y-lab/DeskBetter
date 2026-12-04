# Resultado do teste técnico do vidro (Tarefa 1)

Data: 04/12/2026 · Windows 11 build 26300 · tela 1920×1080 a 100% · Wallpaper Engine ativo.

## Escolhas

| Item | Escolha | Por quê |
|---|---|---|
| `glass` | **G1**: `backgroundMaterial: 'acrylic'` na janela (sem `transparent`) | É o único que desfocou de verdade ([acrilico-perto.png](spike/acrilico-perto.png)). O G2 (`SetWindowCompositionAttribute`, estado 4) deu um cinza chapado, sem desfoque ([accent-acrilico-cinza.png](spike/accent-acrilico-cinza.png)). O G3 (estado 3) deu uma película fraca e retangular. |
| `corners` | **C2**: cantos do próprio Windows (`setDwmCorner('round')`, ~8 px) | Com o acrílico do sistema, `SetWindowRgn` recorta só o conteúdo da página: o vidro continua retangular com cantos do Windows. Conforme a decisão do usuário, fica o desfoque com cantos pequenos. |
| `pin` | **F1**: `setOwner(hwnd, findProgman())` | Os cartões ficam atrás das janelas abertas, continuam visíveis depois do Win+D ([depois-do-win-d.png](spike/depois-do-win-d.png)) e clicar neles não rouba o foco (o primeiro plano passa a ser o `Progman`). |
| `sharedRenderer` | **sim** | Todos os cartões abertos com `window.open` pelo anfitrião ficam em um único processo de renderização. Uma janela criada direto pelo processo principal ganha outro processo. |
| Memória | **136 MB** privados no total (5 processos: principal, GPU, rede, renderizador dos cartões e o da janela criada direto) | Bem abaixo da meta de 400 MB. |

## Outros resultados

- **Arrastar** de um cartão para outro funciona, com o estado guardado no anfitrião (`drop ok item-1`).
- **O clique passa pelo painel** com `setIgnoreMouseEvents(true)`: no ponto do painel, a janela atingida é `SHELLDLL_DefView`, ou seja, a área de trabalho.
- **O painel sem desfoque** (janela `transparent: true` com fundo CSS `rgba`) aparece translúcido, como no v1.
- **A cor do acrílico do sistema segue o tema claro/escuro do Electron** (`nativeTheme.themeSource`) e não aceita uma cor própria. A cor do tema vai numa camada CSS `rgba` por cima do acrílico. Para temas de vidro claro, usar `themeSource = 'light'`; para os escuros, `'dark'`.
- **O acrílico continua aparecendo com a janela inativa** (`focusable: false`).
- Com `backgroundMaterial`, o Windows desenha uma sombra discreta em volta do cartão, mesmo com `hasShadow: false`. Fica assim.

## Consequências para as próximas tarefas

- `surface.adopt`: janela filha com `backgroundMaterial: 'acrylic'` (cartões com desfoque) ou `transparent: true` (painel e modo `'tint'`). Cantos com `setDwmCorner('round')`. Fixação com `setOwner(…, findProgman())`.
- `setRoundRegion` não é usado para o vidro. Fica em `win32.js` só para o painel sem desfoque, onde funciona e dá o raio grande de 38 px.
- Os cartões precisam ser criados com `window.open` pelo anfitrião (um processo só), nunca com `new BrowserWindow` direto.
