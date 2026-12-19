export const dictionary = []
function label(s) {
  return Array.from(s, (c) => '#' + c.charCodeAt(0)).join('') || "''"
}
export function script(text) {
  return text.replace(/L\('([^']+)'\)/g, (_, s) => {
    if (!dictionary.includes(s)) dictionary.push(s)
    return 'L(' + dictionary.indexOf(s) + ')'
  })
}
const lines = []
const add = (...s) => lines.push(...s)
function ctl(type, name, x, y, w, h, props = []) {
  add(
    '  object ' + name + ': T' + type,
    '    Left = ' + x,
    '    Top = ' + (y + 59),
    '    Width = ' + w,
    '    Height = ' + h,
    ...props.map((s) => '    ' + s),
    '  end',
  )
}
function btn(id, text, x, y, w, handler, tag = 0) {
  ctl('Button', id, x, y, w, 30, ['Caption = ' + label(text), 'Tag = ' + tag, 'OnClick = ' + handler])
}
function title(id, text, x, y, w, bold = false) {
  ctl('Label', id, x, y, w, 22, [
    'AutoSize = False',
    'Caption = ' + label(text),
    ...(bold
      ? [
          "Font.Name = 'Microsoft YaHei UI'",
          'Font.Style = [fsBold]',
          'Font.Height = -14',
          'ParentFont = False',
        ]
      : []),
  ])
}
function combo(id, items, x, y, w) {
  ctl('ComboBox', id, x, y, w, 26, [
    'Style = csDropDownList',
    'DropDownCount = 16',
    'OnChange = FilterChange',
    'Items.Strings = (',
    ...items.map((s) => '  ' + label(s)),
    ')',
  ])
}
function list(id, x, y, w, h, cols, events) {
  ctl('ListView', id, x, y, w, h, [
    'ViewStyle = vsReport',
    'ReadOnly = True',
    'RowSelect = True',
    'HideSelection = False',
    'GridLines = True',
    'Columns = <',
    ...cols.flatMap(([name, width]) => [
      '  item',
      '    Caption = ' + label(name),
      '    Width = ' + width,
      '  end',
    ]),
    '>',
    ...events,
  ])
}
export function form(test = false) {
  lines.length = 0
  add(
    'object SolderForm: TSolderForm',
    '  Position = poDesigned',
    '  Left = 8',
    '  Top = 64',
    '  Caption = ' + label('焊点  ·  AD 焊接助手'),
    '  ClientWidth = 466',
    '  ClientHeight = 727',
    "  Font.Name = 'Microsoft YaHei UI'",
    '  Font.Height = -13',
    '  BorderStyle = bsSingle',
    '  BorderIcons = [biSystemMenu, biMinimize]',
    '  FormStyle = fsStayOnTop',
    '  PixelsPerInch = 96',
    '  OnClose = FormClose',
  )
  title('ProjectLabel', '工程', 12, -50, 285, true)
  ctl('ComboBox', 'VariantBox', 302, -55, 152, 27, [
    'Style = csDropDownList',
    'OnChange = VariantChange',
  ])
  ctl('ComboBox', 'SheetBox', 12, -26, 264, 27, ['Style = csDropDownList', 'OnChange = SheetChange'])
  btn('ProbeSch', '图选板', 282, -29, 77, 'ProbeSchClick')
  btn('LayoutBtn', '图板联看', 365, -29, 89, 'LayoutClick')
  title('BoardTitle', '焊接清单', 12, 10, 350, true)
  btn('Reload', '重新读取', 364, 6, 90, 'ReloadClick')
  ctl('Edit', 'FindBox', 12, 42, 311, 26, [
    'OnChange = FilterChange',
    'ShowHint = True',
    'Hint = ' + label('搜索位号、元件值、封装、库参考。多个位号用空格分开'),
  ])
  btn('ClearBtn', '清空', 329, 40, 57, 'ClearClick')
  btn('ReadSel', '板选图', 392, 40, 62, 'FromPCBClick')
  combo(
    'KindBox',
    [
      '全部分类',
      '电阻',
      '电容',
      '芯片',
      '连接器',
      '电感 / 磁珠',
      '发光二极管',
      '二极管',
      '晶体管',
      '晶振',
      '开关 / 按键',
      '保险丝',
      '继电器',
      '测试点',
      '机械 / 标记',
      '其他',
    ],
    12,
    76,
    125,
  )
  combo('SideBox', ['双面', '顶面', '底面'], 143, 76, 82)
  combo('StateBox', ['全部状态', '待焊', '已焊', '不装'], 231, 76, 104)
  ctl('CheckBox', 'MergeBox', 346, 76, 109, 25, [
    'Caption = ' + label('合并同料'),
    'Checked = True',
    'State = cbChecked',
    'OnClick = FilterChange',
  ])
  list(
    'GroupList',
    12,
    110,
    442,
    206,
    [
      ['已焊', 54],
      ['元件值 / 型号', 133],
      ['封装', 108],
      ['位号', 121],
    ],
    ['OnClick = GroupClick', 'OnDblClick = GroupDblClick', 'OnKeyUp = GroupKeyUp'],
  )
  title('GroupInfo', '点击分组高亮同料，选择下方位号可单焊', 12, 323, 442, true)
  list(
    'PartList',
    12,
    350,
    442,
    106,
    [
      ['状态', 65],
      ['位号', 95],
      ['面', 50],
      ['角度', 62],
      ['库参考', 138],
    ],
    ['OnClick = PartClick', 'OnDblClick = PartDblClick', 'OnKeyUp = PartKeyUp'],
  )
  btn('Prev', '上一项', 12, 464, 77, 'PrevClick')
  btn('NextBtn', '下一项', 95, 464, 77, 'NextClick')
  btn('Single', '切换单件', 178, 464, 93, 'SingleClick')
  btn('Batch', '切换整组', 277, 464, 94, 'BatchClick')
  btn('Omit', '不装', 377, 464, 77, 'OmitClick')
  btn('TwoD', '2D', 12, 502, 52, 'ViewClick', 1)
  btn('ThreeD', '3D', 70, 502, 52, 'ViewClick', 2)
  btn('TopBtn', '顶面', 128, 502, 58, 'ViewClick', 3)
  btn('BottomBtn', '底面', 192, 502, 58, 'ViewClick', 4)
  btn('IsoBtn', '斜视', 256, 502, 58, 'ViewClick', 5)
  btn('ZoomBtn', '定位', 320, 502, 62, 'ViewClick', 6)
  btn('FitBtn', '整板', 388, 502, 66, 'ViewClick', 7)
  ctl('CheckBox', 'ZoomBox', 12, 539, 106, 24, ['Caption = ' + label('选中时缩放')])
  ctl('CheckBox', 'LinkBox', 125, 539, 113, 24, [
    'Caption = ' + label('联动原理图'),
    'Checked = True',
    'State = cbChecked',
  ])
  btn('Unselect', '取消高亮', 246, 536, 97, 'UnselectClick')
  btn('UndoBtn', '撤销进度', 349, 536, 105, 'UndoClick')
  title('Summary', '进度', 12, 576, 442, true)
  ctl('ProgressBar', 'Meter', 12, 599, 442, 10, ['Min = 0', 'Max = 100', 'Position = 0'])
  title('HintLabel', '进度自动保存在板卡旁的 .solder-progress 文件', 12, 615, 442)
  title('Tip', '左图右板：右键 PCB 标签，选择「垂直分割」', 12, 640, 440)
  ctl('ListBox', 'Words', 4, 5, 1, 1, [
    'Visible = False',
    'Items.Strings = (',
    ...dictionary.map((s) => '  ' + label(s)),
    ')',
  ])
  add('end')
  return lines.join('\r\n') + '\r\n'
}
