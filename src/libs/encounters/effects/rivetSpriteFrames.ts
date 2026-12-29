// 原创双叶帽森林小精灵色板与逐帧像素矩阵数据（与动画状态机解耦）
export type RivetLeafShapeKey = 'normal' | 'perk' | 'squash' | 'tiltBack'

export type RivetBodyPoseKey =
  | 'leafOnly'
  | 'peekCenter'
  | 'peekBlink'
  | 'peekLeft'
  | 'peekRight'
  | 'crouch'
  | 'jumpKick'
  | 'fallStretch'
  | 'landSquash'
  | 'walkA'
  | 'walkB'
  | 'walkC'
  | 'walkD'
  | 'happyWave'
  | 'slideBack'

export const RIVET_SPRITE_PALETTE: Readonly<Record<string, string>> = {
  O: '#1e1410', // 深棕黑描边
  H: '#dcff85', // 叶片晨露高光
  G: '#7ce24b', // 嫩芽主绿
  M: '#3ea83b', // 叶片中调绿
  D: '#22682b', // 叶片暗部
  S: '#6d3e1e', // 芽茎
  C: '#fff3d4', // 奶油脸亮部
  W: '#efd49e', // 奶油脸下颌柔和阴影
  P: '#f48e86', // 暖粉腮红
  E: '#24140e', // 深棕眼睛
  L: '#ffffff', // 眼神高光
  K: '#a25a2a', // 栗色小披肩
  A: '#cf8241', // 披肩暖光边
  N: '#6c3818', // 披肩褶皱暗部
  Y: '#ffdc68', // 领口橡果金扣
  B: '#522914', // 棕色短靴
  V: '#2f150a'  // 靴底暗部
}

// 双叶帽矩阵（18×8），独立于身体绘制以实现起跳、落地与行走时的叶片惯性滞后
export const RIVET_LEAF_SHAPES: Readonly<Record<RivetLeafShapeKey, readonly string[]>> = {
  normal: [
    '...OOO......OOO...',
    '.OOHGGO....OGHHOO.',
    'OHGGGGGO..OGGGGGHO',
    'OGGGMMMOOOOOMMMGGO',
    '.OOMDDDOSOSODDMOO.',
    '..OOGGGGGGGGGGOO..',
    '..OGGMMMMMMMMGGO..',
    '...OODDDDDDDDOO...'
  ],
  perk: [
    '..OOO........OOO..',
    '.OHGGO......OGHHO.',
    'OHGGGGO....OGGGGHO',
    'OGGGMMOOOOOOMMMGGO',
    '.OOMDDDOSOSODDMOO.',
    '..OOGGGGGGGGGGOO..',
    '..OGGMMMMMMMMGGO..',
    '...OODDDDDDDDOO...'
  ],
  squash: [
    '..................',
    '.OOOO........OOOO.',
    'OHGGGOO....OOGGGHO',
    'OGGGMMMOOOOOMMMGGO',
    'OOMDDDDOSOSODDDMOO',
    '.OOGGGGGGGGGGGGOO.',
    '.OGGMMMMMMMMMMGGO.',
    '..OODDDDDDDDDDOO..'
  ],
  tiltBack: [
    '..OOO......OOO....',
    'OOHGGO....OGHHO...',
    'OHGGGGGO..OGGGGO..',
    '.OGGGMMOOOOOMMGO..',
    '.OOMDDDOSOSODDMOO.',
    '..OOGGGGGGGGGGOO..',
    '..OGGMMMMMMMMGGO..',
    '...OODDDDDDDDOO...'
  ]
}

// 手工逐帧身体姿态矩阵（18×13）
export const RIVET_BODY_POSES: Readonly<Record<RivetBodyPoseKey, readonly string[]>> = {
  leafOnly: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................'
  ],
  peekCenter: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCLECCCCLECCO..',
    '..OCCEECCCCEECCO..',
    '..OCPPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKKNNKKKKNNKKKO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO..OBBO....',
    '...OBBBO..OBBBO...',
    '...OVVVO..OVVVO...'
  ],
  peekBlink: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCCCCCCCCCCO..',
    '..OCCOOCCCCOOCCO..',
    '..OCPPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKKNNKKKKNNKKKO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO..OBBO....',
    '...OBBBO..OBBBO...',
    '...OVVVO..OVVVO...'
  ],
  peekLeft: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCLECCCCLECCCO..',
    '..OCEECCCCEECCCO..',
    '..OPCCCCCCCCPCCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKKNNKKKKNNKKKO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO..OBBO....',
    '...OBBBO..OBBBO...',
    '...OVVVO..OVVVO...'
  ],
  peekRight: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCCCPO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKKNNKKKKNNKKKO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO..OBBO....',
    '...OBBBO..OBBBO...',
    '...OVVVO..OVVVO...'
  ],
  crouch: [
    '..................',
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '.OOOAAAKYYKAAAOOO.',
    'OAAKKKKKKKKKKKKAAO',
    'OKKKKNNKKKKNNKKKKO',
    '.OOOKNNNNNNNNKOOO.',
    '...OBBBO..OBBBO...',
    '..OBBBVO..OVBBBO..',
    '..................'
  ],
  jumpKick: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '.OOOAAAKYYKAAAOO..',
    'OAAKKKKKKKAAAAKO..',
    'OKKNNKKKKKKAAKOO..',
    '.OOKNNNKKKKKOOOBO.',
    '..OBBBO....OOBBBO.',
    '.OVVVO......OVVO..',
    '..................'
  ],
  fallStretch: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '..OOWWCCCCCCWWOO..',
    '.OAAKKAKYYKAKKAAO.',
    'OAKKKKKKKKNNKKKKAO',
    '.OOKKKNNNNNNKKKOO.',
    '...OOKKKKKKKKOO...',
    '....OBBO..OBBO....',
    '....OBBO..OBBO....',
    '....OVVO..OVVO....'
  ],
  landSquash: [
    '..................',
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCOOCCCCOOCCO..',
    '..OCPPCCCCCCPPCO..',
    '..OOWWCCCCCCWWOO..',
    '.OOAAAAKYYKAAAAOO.',
    'OAAKKKKKKKKKKKKAAO',
    'OKKKNNKKKKKKNNKKKO',
    '.OOKNNNNNNNNNNKOO.',
    '..OBBBBO..OBBBBO..',
    '..OVVVVO..OVVVVO..',
    '..................'
  ],
  walkA: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKNNKKKKKKAAKKO.',
    '..OOKNNNNNNNNKOO..',
    '...OBBO....OBBO...',
    '..OBBVO.....OBBVO.',
    '..OVVO.......OVVO.'
  ],
  walkB: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKKNNKKKKNNKKKO.',
    '..OOKNNNNNNNNKOO..',
    '.....OBBO.OBBO....',
    '....OBBVO.OBBVO...',
    '....OVVO...OVVO...'
  ],
  walkC: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKAAKKKKKKNNKKO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO..OBBO....',
    '...OBBVO...OBBVO..',
    '...OVVO.....OVVO..'
  ],
  walkD: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCCLECCCCLECO..',
    '..OCCCEECCCCEECO..',
    '..OCCPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKAAO.',
    '.OKKKNNKKKKNNKKKO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO.OBBO.....',
    '...OBBVO.OBBVO....',
    '...OVVO...OVVO....'
  ],
  happyWave: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCOOCCCCOOCCO..',
    '..OCOCCOCCCCOCCO..',
    '..OCPPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '.OAAKKKKKKKKKKCCOO',
    '.OKKKNNKKKKNNKAAO.',
    '..OOKNNNNNNNNKOO..',
    '....OBBO..OBBO....',
    '...OBBBO..OBBBO...',
    '...OVVVO..OVVVO...'
  ],
  slideBack: [
    '...OCCCCCCCCCCO...',
    '..OCCCCCCCCCCCCO..',
    '..OCCLECCCCLECCO..',
    '..OCCEECCCCEECCO..',
    '..OCPPCCCCCCPPCO..',
    '...OWWCCCCCCWWO...',
    '..OOAAAKYYKAAAOO..',
    '..OAAKKKKKKKKAAO..',
    '..OOKKNNKKNNKKOO..',
    '...OOKNNNNNNKOO...',
    '....OOBBOOBBOO....',
    '.....OVVVVVVO.....',
    '..................'
  ]
}
