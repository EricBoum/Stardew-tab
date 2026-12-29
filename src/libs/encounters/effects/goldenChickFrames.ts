// 原创极稀有金色小鸡色板与探头/起跳/小碎步奔跑逐帧矩阵（数据与动画状态机解耦）
export type GoldenChickPoseKey =
  | 'crownOnly'
  | 'peekCenter'
  | 'peekBlink'
  | 'peekLeft'
  | 'peekRight'
  | 'crouch'
  | 'hopUp'
  | 'landSquash'
  | 'stepA'
  | 'stepB'
  | 'stepC'
  | 'stepD'
  | 'tuckBack'

export const GOLDEN_CHICK_PALETTE: Readonly<Record<string, string>> = {
  O: '#3b1e08', // 暖深棕轮廓
  G: '#ffcf2e', // 主金黄绒羽
  H: '#fff3a1', // 耀眼奶油金高光与呆毛
  W: '#ffffff', // 星光白与眼神高光
  S: '#d98a18', // 焦糖金阴影与小翼折线
  B: '#ff7b1c', // 亮橙小尖喙与小爪
  E: '#1f1208', // 黑亮圆眼
  P: '#ff9b87'  // 柔和暖粉腮红
}

// 14×14 原创金色小鸡逐帧矩阵（奔跑帧默认面朝右侧，向左运动时水平镜像）
export const GOLDEN_CHICK_POSES: Readonly<Record<GoldenChickPoseKey, readonly string[]>> = {
  crownOnly: [
    '......OO......',
    '.....OHWO.....',
    '....OOHHGO....',
    '...OHHGGGGO...',
    '..OHGGGGGGGO..',
    '..OGGGGGGGGO..',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............'
  ],
  peekCenter: [
    '......OO......',
    '.....OHWO.....',
    '....OOHHGO....',
    '...OHHGGGGO...',
    '..OHGGGGGGGO..',
    '..OGWEGGWEGO..',
    '..OGEEBBEEGO..',
    '..OGPGBBGPGO..',
    '..OGGSGGSGGO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '....OB..BO....',
    '....OO..OO....',
    '..............'
  ],
  peekBlink: [
    '......OO......',
    '.....OHWO.....',
    '....OOHHGO....',
    '...OHHGGGGO...',
    '..OHGGGGGGGO..',
    '..OGGGGGGGGO..',
    '..OGOOBBOOGO..',
    '..OGPGBBGPGO..',
    '..OGGSGGSGGO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '....OB..BO....',
    '....OO..OO....',
    '..............'
  ],
  peekLeft: [
    '.....OO.......',
    '....OHWO......',
    '...OOHHGO.....',
    '..OHHGGGGO....',
    '.OHGGGGGGGO...',
    '.OGWEGGWEGO...',
    'OBBEEGGEEGO...',
    '.OOBPGGGGPO...',
    '..OGGSGGSGGO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '....OB..BO....',
    '....OO..OO....',
    '..............'
  ],
  peekRight: [
    '.......OO.....',
    '......OHWO....',
    '.....OOHHGO...',
    '....OHHGGGGO..',
    '...OHGGGGGGGO.',
    '...OGWEGGWEGO.',
    '...OGEEGGEEBBO',
    '...OPGGGGPBOO.',
    '..OGGSGGSGGO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '....OB..BO....',
    '....OO..OO....',
    '..............'
  ],
  crouch: [
    '..............',
    '......OO......',
    '.....OHWO.....',
    '....OOHHGO....',
    '..OOHHGGGGOO..',
    '.OHGGGGGGGGHO.',
    '.OGGGWEGGWEGO.',
    '.OGGGEEGGEEBBO',
    '.OGSGGPGGPBOO.',
    '.OOSGGGGGGSOO.',
    '...OOSSSSOO...',
    '...OBO..OBO...',
    '...OOO..OOO...',
    '..............'
  ],
  hopUp: [
    '......OO......',
    '.....OHWO.....',
    '....OOHHGO....',
    '...OHHGGGGO...',
    '..OHGGGGGGGO..',
    '.OOGGGGWEGGGO.',
    'OHGGGGGGEEGBBO',
    'OSGGSSGGGPBOO.',
    '.OOGGGGGGGOO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '...OBO..OBO...',
    '..............',
    '..............'
  ],
  landSquash: [
    '..............',
    '..............',
    '......OO......',
    '.....OHWO.....',
    '...OOHHGGGO...',
    '.OOHGGGGGGHOO.',
    '.OGGGOOGGGOOGO',
    '.OGGGPGGGGPBBO',
    '.OSGGGGGGGGSO.',
    '..OSSSSSSSSO..',
    '...OBO..OBO...',
    '...OOO..OOO...',
    '..............',
    '..............'
  ],
  stepA: [
    '.......OO.....',
    '......OHWO....',
    '.....OOHHGO...',
    '....OHHGGGGO..',
    '...OHGGGGGGGO.',
    '..OGGGGGWEGGO.',
    '.OOGGGGGEEGBBO',
    '.OHGGSSGGPBOO.',
    '.OSGGSGGGGGO..',
    '..OOSGGGGSO...',
    '....OSSSSO....',
    '...OBO...OBO..',
    '..OOO.....OO..',
    '..............'
  ],
  stepB: [
    '.......OO.....',
    '......OHWO....',
    '.....OOHHGO...',
    '....OHHGGGGO..',
    '...OHGGGGGGGO.',
    '..OGGGGGWEGGO.',
    '.OHGGGGGEEGBBO',
    '.OSGGSSGGPBOO.',
    '..OOGGGGGGGO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '.....OBOBO....',
    '.....OOOO.....',
    '..............'
  ],
  stepC: [
    '.......OO.....',
    '......OHWO....',
    '.....OOHHGO...',
    '....OHHGGGGO..',
    '...OHGGGGGGGO.',
    '..OGGGGGWEGGO.',
    '.OOGGGGGEEGBBO',
    '.OSGGSSGGPBOO.',
    '.OHGGSGGGGGO..',
    '..OOSGGGGSO...',
    '....OSSSSO....',
    '....OBO..OBO..',
    '....OO...OOO..',
    '..............'
  ],
  stepD: [
    '.......OO.....',
    '......OHWO....',
    '.....OOHHGO...',
    '....OHHGGGGO..',
    '...OHGGGGGGGO.',
    '..OGGGGGWEGGO.',
    '.OOGGGGGEEGBBO',
    '.OHGGSSGGPBOO.',
    '..OOGGGGGGGO..',
    '...OSGGGGSO...',
    '....OSSSSO....',
    '....OBO.OBO...',
    '....OO..OO....',
    '..............'
  ],
  tuckBack: [
    '......OO......',
    '.....OHWO.....',
    '....OOHHGO....',
    '...OHHGGGGO...',
    '..OHGGGGGGGO..',
    '..OGWEGGWEGO..',
    '..OGEEBBEEGO..',
    '..OGPGBBGPGO..',
    '...OOGGGGOO...',
    '....OSSSSO....',
    '....OB..BO....',
    '..............',
    '..............',
    '..............'
  ]
}
