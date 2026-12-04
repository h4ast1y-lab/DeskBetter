// Gera os arquivos dos widgets do Rainmeter a partir de um tema.
// Tudo é desenhado para uma tela de 1920x1080; o app centraliza em telas maiores.

const hexToRgb = (hex, alpha) => {
  const h = String(hex || '#ffffff').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return alpha === undefined ? rgb.join(',') : [...rgb, Math.round(alpha)].join(',');
};

// Posição de cada widget (em pixels de uma tela 1920x1080).
const GEOMETRY = {
  Painel: { x: 150, y: 110, clickThrough: true, order: -10 },
  Lateral: { x: 40, y: 150 },
  Relogio: { x: 215, y: 150 },
  Calendario: { x: 205, y: 330 },
  Saudacao: { x: 1440, y: 150 },
  Galeria: { x: 1390, y: 280 },
  Player: { x: 1390, y: 666 },
  Dock: { x: null, y: 905 }, // x centralizado conforme o número de ícones
};
const PANEL = { w: 1620, h: 750 };

const WIDGETS = [
  ['Painel', 'Painel de vidro'],
  ['Lateral', 'Barra de atalhos'],
  ['Relogio', 'Relógio e data'],
  ['Calendario', 'Calendário'],
  ['Saudacao', 'Saudação'],
  ['Galeria', 'Galeria de imagens'],
  ['Player', 'Player de música'],
  ['Dock', 'Dock de programas'],
];

const head = (name, update = -1) =>
  `[Rainmeter]\nUpdate=${update}\nAccurateText=1\nDynamicWindowSize=1\n\n[Metadata]\nName=Vitral - ${name}\nAuthor=Vitral\n\n[Variables]\n@Include=#@#Variables.inc\n\n`;

// Ação do Rainmeter que abre um programa, site ou pasta.
const runAction = (target, args = '') => `["${target}"${args ? ' ' + args : ''}]`;

function variables(t, port) {
  const c = t.colors;
  return {
    Accent: hexToRgb(c.accent),
    Glass: hexToRgb(c.glass, c.glassAlpha),
    GlassBorder: hexToRgb(c.glass, Math.min(255, c.glassAlpha + 70)),
    Card: hexToRgb(c.card, 235),
    CardText: hexToRgb(c.cardText),
    Text: hexToRgb(c.text),
    TextSoft: hexToRgb(c.text, 170),
    Font: t.fonts?.text || 'Segoe UI Variable Display',
    FontClock: t.fonts?.clock || 'Consolas',
    UserName: t.userName || 'Você',
    UserInitial: (t.userName || 'V').trim().charAt(0).toUpperCase(),
    SearchUrl: t.searchUrl || 'https://www.google.com',
    ApiPort: port,
  };
}

const painel = () => head('Painel') + `[MeterPanel]
Meter=Shape
Shape=Rectangle 1,1,${PANEL.w - 2},${PANEL.h - 2},38 | Fill Color #Glass# | StrokeWidth 1.5 | Stroke Color #GlassBorder#
`;

function lateral(links) {
  const step = 62;
  const h = 44 + (links.length + 1) * step;
  let s = head('Atalhos') + `[MeterBg]
Meter=Shape
Shape=Rectangle 1,1,74,${h},37 | Fill Color #Glass# | StrokeWidth 1.5 | Stroke Color #GlassBorder#

[MeterSearch]
Meter=Shape
Shape=Ellipse 36,43,10 | Fill Color 0,0,0,0 | StrokeWidth 3 | Stroke Color #Text#
Shape2=Line 43,50,51,58 | StrokeWidth 3.5 | Stroke Color #Text# | StrokeStartCap Round | StrokeEndCap Round
Shape3=Rectangle 14,22,48,48,24 | Fill Color 0,0,0,1 | StrokeWidth 0
LeftMouseUpAction=["#SearchUrl#"]
ToolTipText=Pesquisar

`;
  links.forEach((l, i) => {
    const cy = 46 + (i + 1) * step;
    s += `[MeterLink${i + 1}Bg]
Meter=Shape
Shape=Ellipse 38,${cy},25 | Fill Color 255,255,255,240 | StrokeWidth 0
LeftMouseUpAction=${runAction(l.url)}
MouseOverAction=[!SetOption MeterLink${i + 1}Bg Shape "Ellipse 38,${cy},27 | Fill Color #Accent# | StrokeWidth 0"][!UpdateMeter MeterLink${i + 1}Bg][!Redraw]
MouseLeaveAction=[!SetOption MeterLink${i + 1}Bg Shape "Ellipse 38,${cy},25 | Fill Color 255,255,255,240 | StrokeWidth 0"][!UpdateMeter MeterLink${i + 1}Bg][!Redraw]
ToolTipText=${l.name}
DynamicVariables=1

[MeterLink${i + 1}Icon]
Meter=Image
ImageName=#@#Icons\\link${i + 1}.png
X=${38 - 14}
Y=${cy - 14}
W=28
H=28
PreserveAspectRatio=1
LeftMouseUpAction=${runAction(l.url)}

`;
  });
  return s;
}

const relogio = (t) => head('Relógio', 1000) + `[MeasureTime]
Measure=Time
Format=${t.clock24 === false ? '%I:%M' : '%H:%M'}

[MeasureDate]
Measure=Time
Format=%A  %d/%m
FormatLocale=pt-BR

[MeterTime]
Meter=String
MeasureName=MeasureTime
FontFace=#FontClock#
FontSize=72
FontWeight=700
FontColor=#Text#
AntiAlias=1
X=0
Y=0

[MeterDate]
Meter=String
MeasureName=MeasureDate
FontFace=#Font#
FontSize=15
FontWeight=600
FontColor=#TextSoft#
StringCase=Proper
AntiAlias=1
X=6
Y=0R
`;

const calendario = () => head('Calendário', 1000) + `[MeasureMonth]
Measure=Time
Format=%B
FormatLocale=pt-BR

[MeasureCalendar]
Measure=Script
ScriptFile=#@#Scripts\\Calendario.lua
UpdateDivider=60

[MeterBg]
Meter=Shape
Shape=Rectangle 0,0,300,360,26 | Fill Color #Card# | StrokeWidth 0
Shape2=Line 50,66,250,66 | StrokeWidth 1.5 | Stroke Color #CardText#,120
Shape3=Rectangle 120,336,60,5,2.5 | Fill Color #CardText#,200 | StrokeWidth 0

[MeterMonth]
Meter=String
MeasureName=MeasureMonth
FontFace=#Font#
FontSize=20
FontWeight=700
FontColor=#CardText#
StringCase=Proper
StringAlign=Center
AntiAlias=1
X=150
Y=20

[MeterWeek]
Meter=String
Text=" D  S  T  Q  Q  S  S"
FontFace=Consolas
FontSize=14
FontColor=#CardText#,150
StringAlign=Center
AntiAlias=1
X=150
Y=84

[MeterDays]
Meter=String
Text=""
FontFace=Consolas
FontSize=14
FontWeight=600
FontColor=#CardText#
StringAlign=Center
InlineSetting=Weight | 900
InlineSetting2=Color | #Accent#
InlineSetting3=Underline
AntiAlias=1
DynamicVariables=1
X=150
Y=114
`;

const calendarioLua = () => `-- Monta a grade de dias do mês atual e destaca o dia de hoje.
function Update()
  local t = os.date('*t')
  local first = os.time({ year = t.year, month = t.month, day = 1, hour = 12 })
  local offset = tonumber(os.date('%w', first))
  local total = os.date('*t', os.time({ year = t.year, month = t.month + 1, day = 0, hour = 12 })).day
  local cells = {}
  for _ = 1, offset do cells[#cells + 1] = '  ' end
  for d = 1, total do cells[#cells + 1] = string.format('%2d', d) end
  while #cells % 7 ~= 0 do cells[#cells + 1] = '  ' end
  local rows = {}
  for i = 1, #cells, 7 do
    rows[#rows + 1] = table.concat(cells, ' ', i, i + 6)
  end
  SKIN:Bang('!SetOption', 'MeterDays', 'Text', table.concat(rows, '#CRLF#'))
  SKIN:Bang('!SetOption', 'MeterDays', 'InlinePattern', '(?<![0-9])' .. t.day .. '(?![0-9])')
  SKIN:Bang('!SetOption', 'MeterDays', 'InlinePattern2', '(?<![0-9])' .. t.day .. '(?![0-9])')
  SKIN:Bang('!SetOption', 'MeterDays', 'InlinePattern3', '(?<![0-9])' .. t.day .. '(?![0-9])')
  SKIN:Bang('!UpdateMeter', 'MeterDays')
  SKIN:Bang('!Redraw')
  return t.day
end
`;

const saudacao = () => head('Saudação', 1000) + `[MeasureHour]
Measure=Time
Format=%H
IfCondition=MeasureHour < 5
IfTrueAction=[!SetOption MeterHi Text "Boa noite, #UserName#!"]
IfCondition2=(MeasureHour >= 5) && (MeasureHour < 12)
IfTrueAction2=[!SetOption MeterHi Text "Bom dia, #UserName#!"]
IfCondition3=(MeasureHour >= 12) && (MeasureHour < 18)
IfTrueAction3=[!SetOption MeterHi Text "Boa tarde, #UserName#!"]
IfCondition4=MeasureHour >= 18
IfTrueAction4=[!SetOption MeterHi Text "Boa noite, #UserName#!"]

[MeterPill]
Meter=Shape
Shape=Rectangle 110,0,190,46,23 | Fill Color 255,255,255,225 | StrokeWidth 0
Shape2=Ellipse 277,23,18 | Fill Color #Accent# | StrokeWidth 0

[MeterName]
Meter=String
Text=#UserName#
FontFace=#Font#
FontSize=13
FontWeight=700
FontColor=30,30,40
StringAlign=LeftCenter
ClipString=1
W=130
AntiAlias=1
X=130
Y=23

[MeterInitial]
Meter=String
Text=#UserInitial#
FontFace=#Font#
FontSize=12
FontWeight=800
FontColor=255,255,255
StringAlign=CenterCenter
AntiAlias=1
X=277
Y=23

[MeterHi]
Meter=String
Text=Oi, #UserName#!
FontFace=#Font#
FontSize=20
FontWeight=700
FontColor=#Text#
StringAlign=Right
AntiAlias=1
X=300
Y=66
`;

function galeria(images, folder) {
  const size = 172;
  const gap = 16;
  let s = head('Galeria');
  images.slice(0, 4).forEach((file, i) => {
    const x = (i % 2) * (size + gap);
    const y = Math.floor(i / 2) * (size + gap);
    const open = runAction(folder || `#@#Gallery\\${file}`);
    s += `[MeterMask${i + 1}]
Meter=Shape
Shape=Rectangle ${x},${y},${size},${size},22 | Fill Color 255,255,255 | StrokeWidth 0

[MeterImage${i + 1}]
Meter=Image
ImageName=#@#Gallery\\${file}
X=${x}
Y=${y}
W=${size}
H=${size}
PreserveAspectRatio=2
Container=MeterMask${i + 1}

[MeterFrame${i + 1}]
Meter=Shape
Shape=Rectangle ${x + 1.5},${y + 1.5},${size - 3},${size - 3},21 | Fill Color 0,0,0,1 | StrokeWidth 3 | Stroke Color 255,255,255,230
LeftMouseUpAction=${open}

`;
  });
  return s;
}

const player = () => head('Player', 1000) + `[MeasureNP]
Measure=WebParser
URL=http://127.0.0.1:#ApiPort#/np
UpdateRate=1
RegExp=(?siU)^(.*)\\|(.*)\\|(.*)$
Logging=0

[MeasureTitle]
Measure=WebParser
URL=[MeasureNP]
StringIndex=1

[MeasureArtist]
Measure=WebParser
URL=[MeasureNP]
StringIndex=2

[MeasureStatus]
Measure=WebParser
URL=[MeasureNP]
StringIndex=3
IfMatch=Playing
IfMatchAction=[!HideMeter MeterPlay][!ShowMeter MeterPause][!Redraw]
IfNotMatchAction=[!ShowMeter MeterPlay][!HideMeter MeterPause][!Redraw]

[MeasureCmdPrev]
Measure=Plugin
Plugin=RunCommand
Program=curl.exe
Parameter=-s http://127.0.0.1:#ApiPort#/media/prev
State=Hide

[MeasureCmdToggle]
Measure=Plugin
Plugin=RunCommand
Program=curl.exe
Parameter=-s http://127.0.0.1:#ApiPort#/media/toggle
State=Hide

[MeasureCmdNext]
Measure=Plugin
Plugin=RunCommand
Program=curl.exe
Parameter=-s http://127.0.0.1:#ApiPort#/media/next
State=Hide

[MeterBg]
Meter=Shape
Shape=Rectangle 0,0,360,92,24 | Fill Color 255,255,255,215 | StrokeWidth 0
Shape2=Ellipse 46,46,28 | Fill Color 25,25,30 | StrokeWidth 0
Shape3=Ellipse 46,46,18 | Fill Color 0,0,0,0 | StrokeWidth 1 | Stroke Color 255,255,255,40
Shape4=Ellipse 46,46,7 | Fill Color #Accent# | StrokeWidth 0

[MeterTitle]
Meter=String
MeasureName=MeasureTitle
FontFace=#Font#
FontSize=12
FontWeight=700
FontColor=30,30,40
ClipString=1
W=255
AntiAlias=1
X=88
Y=14

[MeterArtist]
Meter=String
MeasureName=MeasureArtist
FontFace=#Font#
FontSize=10
FontColor=30,30,40,160
ClipString=1
W=255
AntiAlias=1
X=88
Y=34

[MeterPrev]
Meter=String
Text=[\\xE892]
FontFace=Segoe MDL2 Assets
FontSize=14
FontColor=30,30,40
AntiAlias=1
X=88
Y=58
LeftMouseUpAction=[!CommandMeasure MeasureCmdPrev "Run"]

[MeterPlay]
Meter=String
Text=[\\xE768]
FontFace=Segoe MDL2 Assets
FontSize=14
FontColor=30,30,40
AntiAlias=1
X=126
Y=58
LeftMouseUpAction=[!CommandMeasure MeasureCmdToggle "Run"]

[MeterPause]
Meter=String
Text=[\\xE769]
FontFace=Segoe MDL2 Assets
FontSize=14
FontColor=30,30,40
AntiAlias=1
X=126
Y=58
Hidden=1
LeftMouseUpAction=[!CommandMeasure MeasureCmdToggle "Run"]

[MeterNext]
Meter=String
Text=[\\xE893]
FontFace=Segoe MDL2 Assets
FontSize=14
FontColor=30,30,40
AntiAlias=1
X=164
Y=58
LeftMouseUpAction=[!CommandMeasure MeasureCmdNext "Run"]
`;

const DOCK = { slot: 64, icon: 46, pad: 20, h: 86 };
const dockWidth = (n) => DOCK.pad * 2 + n * DOCK.slot - (DOCK.slot - DOCK.icon);

function dock(items) {
  const w = dockWidth(items.length);
  const top = (DOCK.h - DOCK.icon) / 2;
  let s = head('Dock') + `[MeterBg]
Meter=Shape
Shape=Rectangle 1,1,${w},${DOCK.h},${DOCK.h / 2} | Fill Color #Glass# | StrokeWidth 1.5 | Stroke Color #GlassBorder#

`;
  items.forEach((it, i) => {
    const x = DOCK.pad + i * DOCK.slot;
    s += `[MeterDock${i + 1}]
Meter=Image
ImageName=#@#Icons\\dock${i + 1}.png
X=${x}
Y=${top}
W=${DOCK.icon}
H=${DOCK.icon}
PreserveAspectRatio=1
SolidColor=0,0,0,1
ToolTipText=${it.name}
LeftMouseUpAction=${runAction(it.run, it.args)}
MouseOverAction=[!SetOption MeterDock${i + 1} Y ${top - 7}][!UpdateMeter MeterDock${i + 1}][!Redraw]
MouseLeaveAction=[!SetOption MeterDock${i + 1} Y ${top}][!UpdateMeter MeterDock${i + 1}][!Redraw]

`;
  });
  return s;
}

// Devolve { arquivos: { 'Pasta\\arquivo.ini': conteúdo }, skins: [{ config, x, y, ... }] }
function buildSuite(theme, { port, galleryFiles, origin, suite }) {
  const on = theme.widgets || {};
  const files = {
    '@Resources\\Variables.inc': '[Variables]\n' + Object.entries(variables(theme, port)).map(([k, v]) => `${k}=${v}`).join('\n') + '\n',
    '@Resources\\Scripts\\Calendario.lua': calendarioLua(),
  };
  const build = {
    Painel: () => painel(),
    Lateral: () => lateral(theme.links || []),
    Relogio: () => relogio(theme),
    Calendario: () => calendario(),
    Saudacao: () => saudacao(),
    Galeria: () => (galleryFiles.length ? galeria(galleryFiles, theme.galleryFolder) : null),
    Player: () => player(),
    Dock: () => ((theme.dock || []).length ? dock(theme.dock) : null),
  };
  const skins = [];
  for (const [name] of WIDGETS) {
    if (on[name] === false) continue;
    const text = build[name]();
    if (!text) continue;
    files[`${name}\\${name}.ini`] = text;
    const g = GEOMETRY[name];
    const x = name === 'Dock' ? (1920 - dockWidth(theme.dock.length)) / 2 : g.x;
    skins.push({ config: `${suite}\\${name}`, x: origin.x + x, y: origin.y + g.y, clickThrough: !!g.clickThrough, order: g.order || 0 });
  }
  return { files, skins };
}

module.exports = { buildSuite, WIDGETS, hexToRgb };
