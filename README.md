# Vitral (protótipo)

Painel de controle de temas para o Windows. Um tema junta:

- **papel de parede**, aplicado pelo Wallpaper Engine;
- **widgets** (painel de vidro, atalhos, relógio, calendário, saudação, galeria, player, dock), desenhados pelo Rainmeter;
- **cores, nome, atalhos e programas da dock**.

## Abrir

```powershell
npm start
```

Fechar a janela não encerra o app: ele fica na bandeja (perto do relógio), porque o player de música depende dele. Para sair, use o botão direito no ícone da bandeja e depois **Sair**.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Temas | `themes/*.json` (um arquivo por tema) |
| Widgets gerados | `Documentos\Rainmeter\Skins\Vitral` |
| Layout do Rainmeter | `%APPDATA%\Rainmeter\Layouts\Vitral` |
| Seu layout antigo | `%APPDATA%\Rainmeter\Layouts\Antes do Vitral` (o tema "Como era antes" volta para ele) |

## Arquivos do app

- `main.js`: janela, bandeja e servidor local (porta 47821) que o player do Rainmeter consulta
- `src/apply.js`: aplica um tema (papel de parede, ícones, galeria, widgets)
- `src/skins.js`: gera os widgets do Rainmeter
- `src/wallpaperEngine.js` e `src/rainmeter.js`: integrações
- `src/media.ps1` e `src/media.js`: leem o que está tocando pelos controles de mídia do Windows
- `ui/`: a interface
