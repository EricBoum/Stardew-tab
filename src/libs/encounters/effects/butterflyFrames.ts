// 原创晴朗白天像素蝴蝶色板与四档双翅开合逐帧矩阵（数据与动画状态机解耦）
export type ButterflyPoseKey = 'wingsWide' | 'wingsMid' | 'wingsUp' | 'wingsFold'

export const BUTTERFLY_PALETTE: Readonly<Record<string, string>> = {
  O: '#24140d', // 深棕黑轮廓
  B: '#3a2216', // 虫身与触角
  A: '#ff8f28', // 暖橘主翼色
  G: '#ffd24c', // 金黄翼面亮部
  C: '#fff6d1', // 奶油白翼斑
  D: '#c9531d', // 深橘翅缘层次
  S: '#88dcff'  // 浅青蓝下翅点缀斑
}

// 14×12 原创蝴蝶逐帧像素矩阵，明确区分全展、半展、高合、停歇合翅四种姿态
export const BUTTERFLY_POSES: Readonly<Record<ButterflyPoseKey, readonly string[]>> = {
  wingsWide: [
    '....O....O....',
    '..OO.O..O.OO..',
    '.OCGO.BB.OGCO.',
    'OAGGAOBBOAGGAO',
    'OAGGAGBBGAGGGO',
    'ODAAAGBBGAAADO',
    '.OODDOBBODDOO.',
    '..OAGOBBOGAOO.',
    '.OAGSO..OSGAO.',
    '.ODSSO..OSSDO.',
    '..OOO....OOO..',
    '..............'
  ],
  wingsMid: [
    '....O....O....',
    '...O.O..O.O...',
    '..OCGO..OGCO..',
    '..OAGOBBOGAOO.',
    '.OAGGOBBOGGAO.',
    '.ODAGOBBOGADO.',
    '..ODDOBBODDO..',
    '..OAGOBBOGAO..',
    '...OSOBBOSO...',
    '...OO....OO...',
    '..............',
    '..............'
  ],
  wingsUp: [
    '...OO....OO...',
    '..OCGO..OGCO..',
    '..OAGO..OGAO..',
    '...OAG..GAO...',
    '...ODGBBGDO...',
    '....OOBBOO....',
    '....OAGGAO....',
    '....ODSBDO....',
    '.....OBBO.....',
    '......OO......',
    '..............',
    '..............'
  ],
  wingsFold: [
    '.....OO.......',
    '....OCGO......',
    '...OAGGO......',
    '...OAGAGO..O..',
    '..ODAGGAO.O...',
    '..ODAGGOOBO...',
    '...OAGOBBO....',
    '...ODSOOBO....',
    '....OOOBBO....',
    '......OBO.....',
    '.......O......',
    '..............'
  ]
}
