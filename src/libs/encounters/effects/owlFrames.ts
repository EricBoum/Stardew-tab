// 原创夜间猫头鹰色板与近/中/远三档展翅拍翼滑翔逐帧矩阵（暗色轮廓 + 月光羽缘高光）
export type OwlTier = 'near' | 'mid' | 'far'
export type OwlPoseKey = 'wingsUp' | 'wingsMid' | 'wingsDown' | 'glide'

export const OWL_PALETTE: Readonly<Record<string, string>> = {
  O: '#0b1020', // 深墨夜色轮廓
  B: '#2b3554', // 暗蓝褐主羽
  M: '#4e5d84', // 中调夜羽层次
  C: '#8c9ec4', // 胸腹淡纹羽
  L: '#b9d8ff', // 清冷月光银蓝羽缘
  W: '#eff7ff', // 月光翅尖与眉羽高光
  Y: '#ffd95e', // 琥珀金圆眼
  K: '#121018'  // 瞳孔与钩喙
}

// 默认面朝右上方斜飞，向左起飞时水平镜像
export const OWL_SPRITES: Readonly<Record<OwlTier, Readonly<Record<OwlPoseKey, readonly string[]>>>> = {
  near: {
    wingsUp: [
      '..WW..............WW..',
      '.WLLOO..........OOLLW.',
      '.OLMBOO........OOBMLO.',
      '..OLMBBO......OBBMLO..',
      '...OLMBBO.OO.OBBMLO...',
      '....OLMBBOLLOBBMLO....',
      '.....OOBBWBBWBBOO.....',
      '......OBBYKBYKBO......',
      '......OBBCKBCBO.......',
      '.....OOBMCCCCMBO......',
      '....OBBMMCCCMMBO......',
      '.....OOBBBMMBBO.......',
      '......OOBBLLO.........',
      '........OOOO..........'
    ],
    wingsMid: [
      '......................',
      '......................',
      '.......OOWWWWOO.......',
      '.WWLLLLOBBMMBBOLLLLWW.',
      'WLLMMMMOBBYKBYKOMMMLLW',
      'OLMBBBBBBCKBCBBBBBBMLO',
      '.OOBBBBBMCCCCMBBBBBBOO',
      '...OOBBBMMCCCMMBBBBOO.',
      '.....OOOBBMMBBBOOO....',
      '.......OOBBBLLO.......',
      '........OOBBLO........',
      '..........OO..........',
      '......................',
      '......................'
    ],
    wingsDown: [
      '......................',
      '........OOWWOO........',
      '.......OBBMMBBO.......',
      '......OBBYKBYKBO......',
      '.....OOBBCKBCBOOO.....',
      '....OBBBMCCCCMBBBO....',
      '...OLMBBMMCCCMMBMLO...',
      '..OLMBBOOBBMMBOOBMLO..',
      '.OLMBBO..OOBBOO..OBMLO',
      '.WLLOO....OOOO....OLLW',
      '..WW...............WW.',
      '......................',
      '......................',
      '......................'
    ],
    glide: [
      '......................',
      '....WW..........WW....',
      '..WWLLOO......OOLLWW..',
      '.WLLMMBOO.OO.OOBMMLLW.',
      'OLMBBBBBOLLLOBBBBBBMLO',
      '.OOBBBBBBYYKYBBBBBBBOO',
      '...OOOBBMCCCCMBBOOO...',
      '......OOBMMCMMBO......',
      '.......OOBBBLLO.......',
      '........OOBBLO........',
      '..........OO..........',
      '......................',
      '......................',
      '......................'
    ]
  },
  mid: {
    wingsUp: [
      '.W..........W...',
      'WLO........OLW..',
      '.OLBO....OBLO...',
      '..OLBOOOOBLO....',
      '...OOBYYBOO.....',
      '....OBCCBO......',
      '...OOBMMBBO.....',
      '....OOBBLO......',
      '......OO........',
      '................'
    ],
    wingsMid: [
      '................',
      '.....OOWWOO.....',
      'WLLLOBBMMBOLLLW.',
      'OLMBBBYYKBBBMLO.',
      '.OOBBMCCCMBBOO..',
      '...OOBBMMBBO....',
      '.....OOBLO......',
      '.......OO.......',
      '................',
      '................'
    ],
    wingsDown: [
      '.....OOWWOO.....',
      '....OBBYYBBO....',
      '...OBBMCCMBBO...',
      '..OLMBBBBBMLO...',
      '.OLMBO.OO.OBMLO.',
      '.WLO........OLW.',
      '..W..........W..',
      '................',
      '................',
      '................'
    ],
    glide: [
      '................',
      '..WW......WW....',
      'WLLBO.OO.OBLLW..',
      'OLMBBBYYKBBMLO..',
      '.OOBBMCCMBBOO...',
      '....OOBBLLO.....',
      '......OOO.......',
      '................',
      '................',
      '................'
    ]
  },
  far: {
    wingsUp: [
      'W.......W.',
      '.LO...OL..',
      '..OBBBO...',
      '...OLO....',
      '..........',
      '..........'
    ],
    wingsMid: [
      '..........',
      'WLLOBBOLLW',
      '..OBLMBO..',
      '....OO....',
      '..........',
      '..........'
    ],
    wingsDown: [
      '...OLLO...',
      '..OBBBBO..',
      '.OL....LO.',
      'W........W',
      '..........',
      '..........'
    ],
    glide: [
      '.W.....W..',
      'WLOBBBOLW.',
      '...OLLO...',
      '..........',
      '..........',
      '..........'
    ]
  }
}
