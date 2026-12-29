// 原创白天松鼠色板与身体/蓬松卷尾分层逐帧矩阵（数据与动画状态机解耦）
export type SquirrelBodyPoseKey =
  | 'runA'
  | 'runB'
  | 'runC'
  | 'runD'
  | 'sitFront'
  | 'sitLookLeft'
  | 'sitLookRight'
  | 'sitBlink'
  | 'hopOff'

export type SquirrelTailPoseKey = 'tailStream' | 'tailLift' | 'tailCurl' | 'tailSway'

export const SQUIRREL_PALETTE: Readonly<Record<string, string>> = {
  O: '#26140c', // 深棕黑轮廓
  R: '#c85e24', // 暖栗红主毛色
  H: '#eb8d44', // 阳光暖橙高光毛
  D: '#8a3916', // 深褐背纹与阴影
  C: '#fff0cf', // 奶油浅腹与颊部
  T: '#f7c582', // 蓬松卷尾尾尖亮色
  E: '#1a0e09', // 黑亮圆眼
  W: '#ffffff', // 眼神高光
  N: '#4a1c10'  // 小鼻尖
}

// 11×13 独立蓬松大卷尾矩阵，按奔跑/张望状态随步态滞后摆动
export const SQUIRREL_TAIL_POSES: Readonly<Record<SquirrelTailPoseKey, readonly string[]>> = {
  tailStream: [
    '...........',
    '...........',
    '..OOOOO....',
    '.OHTTTHO...',
    'OHHHHRRHO..',
    'ORRRDRRRHO.',
    'ODDRRRDRRRO',
    '.OODRRRRRO.',
    '...OODDDRO.',
    '.....OOORO.',
    '.......OOO.',
    '...........',
    '...........'
  ],
  tailLift: [
    '...OOOOO...',
    '..OHTTTHO..',
    '.OHHHHRRHO.',
    '.ORRRDRRRHO',
    '.ODDRRRDRRO',
    '..OODRRRRRO',
    '....OODDRRO',
    '......OORRO',
    '.......OORO',
    '........OO.',
    '...........',
    '...........',
    '...........'
  ],
  tailCurl: [
    '....OOOO...',
    '..OOHTTTO..',
    '.OHTTHHRHO.',
    'OHTHHRRRRHO',
    'OHHRRDRRRRO',
    'ORRRDRRRRRO',
    'ODDRRRRDRRO',
    '.OODRRRDRO.',
    '...OODDRRO.',
    '.....OORRO.',
    '......OO...',
    '...........',
    '...........'
  ],
  tailSway: [
    '.....OOOO..',
    '...OOHTTTO.',
    '..OHTTHHRHO',
    '.OHTHHRRRRO',
    '.OHHRRDRRRO',
    '.ORRRDRRRRO',
    '..ODRRRRDRO',
    '...OODRRRO.',
    '.....OORRO.',
    '......OORO.',
    '.......OO..',
    '...........',
    '...........'
  ]
}

// 16×13 松鼠身体逐帧矩阵（默认面朝右侧，向左运动时水平镜像）
export const SQUIRREL_BODY_POSES: Readonly<Record<SquirrelBodyPoseKey, readonly string[]>> = {
  runA: [
    '................',
    '..........OO....',
    '.........OHCO...',
    '........ORRRRO..',
    '.......OHRRWEON.',
    '....OOOORRRCEOO.',
    '..OOHHRRRRRO....',
    '.OHRRRDRRRRRO...',
    '.ORRRCCRRRRHRO..',
    '..OODCCCRRRRO...',
    '.OODO......OODO.',
    'ODO..........ODO',
    '................'
  ],
  runB: [
    '..........OO....',
    '.........OHCO...',
    '........ORRRRO..',
    '.......OHRRWEON.',
    '....OOOORRRCEOO.',
    '..OOHHRRRRRRO...',
    '.OHRRRDRRRRRRO..',
    '.ORRRCCRRRRRO...',
    '..OODCCCRRRO....',
    '...OOD...OOD....',
    '....OO....OO....',
    '................',
    '................'
  ],
  runC: [
    '................',
    '................',
    '..........OO....',
    '.........OHCO...',
    '........ORRRRO..',
    '...OOOOOHRRWEON.',
    '..OHHRRRRRRCEOO.',
    '.ORRRDRRRRRRO...',
    '.ODRRCCCRRRRO...',
    '..OODCCCRROO....',
    '....OOD..OOD....',
    '...ODO....ODO...',
    '................'
  ],
  runD: [
    '................',
    '..........OO....',
    '.........OHCO...',
    '........ORRRRO..',
    '....OOOOHRRWEON.',
    '..OOHHRRRRRCEOO.',
    '.OHRRDDRRRRRO...',
    '.ORRRCCCRRRRO...',
    '..OODCCCRRRRO...',
    '..OODO....OODO..',
    '.ODO.......ODO..',
    '................',
    '................'
  ],
  sitFront: [
    '.......OO..OO...',
    '......OHCOCHHO..',
    '......ORRRRRRO..',
    '.....OHRWEERHRO.',
    '.....ORRECCERRO.',
    '......ORRCCRRO..',
    '.....OOHRRRRHOO.',
    '....OHRRCCCRRHO.',
    '....ORRRCCCRRRO.',
    '....ODRRCCCRRDO.',
    '.....OODCCCCDOO.',
    '....OODO...OODO.',
    '....OOO.....OOO.'
  ],
  sitLookLeft: [
    '......OO..OO....',
    '.....OHCOCHHO...',
    '.....ORRRRRRO...',
    '....NOEWWRRHRO..',
    '.....OECERRRRO..',
    '......ORRCCRRO..',
    '.....OOHRRRRHOO.',
    '....OHRRCCCRRHO.',
    '....ORRRCCCRRRO.',
    '....ODRRCCCRRDO.',
    '.....OODCCCCDOO.',
    '....OODO...OODO.',
    '....OOO.....OOO.'
  ],
  sitLookRight: [
    '........OO..OO..',
    '.......OHCOCHHO.',
    '.......ORRRRRRO.',
    '......OHRRWWEON.',
    '......ORRRRECEO.',
    '......ORRCCRRO..',
    '.....OOHRRRRHOO.',
    '....OHRRCCCRRHO.',
    '....ORRRCCCRRRO.',
    '....ODRRCCCRRDO.',
    '.....OODCCCCDOO.',
    '....OODO...OODO.',
    '....OOO.....OOO.'
  ],
  sitBlink: [
    '.......OO..OO...',
    '......OHCOCHHO..',
    '......ORRRRRRO..',
    '.....OHRRRRRHRO.',
    '.....ORROCCORRO.',
    '......ORRCCRRO..',
    '.....OOHRRRRHOO.',
    '....OHRRCCCRRHO.',
    '....ORRRCCCRRRO.',
    '....ODRRCCCRRDO.',
    '.....OODCCCCDOO.',
    '....OODO...OODO.',
    '....OOO.....OOO.'
  ],
  hopOff: [
    '...........OO...',
    '..........OHCO..',
    '.........ORRRRO.',
    '........OHRRWEON',
    '.....OOOORRRCEOO',
    '...OOHHRRRRRO...',
    '..OHRRDRRRRRO...',
    '..ORRRCCRRRO....',
    '...OODCCROO.....',
    '..OODO...OO.....',
    '.ODO............',
    '................',
    '................'
  ]
}
