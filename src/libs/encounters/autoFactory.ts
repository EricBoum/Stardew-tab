import { createButterflyEffect } from './effects/butterfly'
import { createDoubleRainbowEffect } from './effects/doubleRainbow'
import { createGoldenChickEffect } from './effects/goldenChick'
import { createMeteorShowerEffect } from './effects/meteorShower'
import { createOwlEffect } from './effects/owl'
import { createSquirrelEffect } from './effects/squirrel'
import type { AutoEncounterId, EncounterEffectInstance } from './types'

export interface AutoEncounterFactoryContext {
  getMeteorClearance: () => { x: number; y: number };
  pickSign: () => 1 | -1;
}

// 统一自动奇遇与山谷生灵工厂映射表，避免在编排 hook 中堆砌条件分支
export const createAutoEncounterEffect = (
  id: AutoEncounterId,
  context: AutoEncounterFactoryContext
): EncounterEffectInstance => {
  switch (id) {
    case 'meteor-shower':
      return createMeteorShowerEffect({
        moonClearanceCenter: context.getMeteorClearance()
      })
    case 'double-rainbow':
      return createDoubleRainbowEffect()
    case 'butterfly':
      return createButterflyEffect({
        side: context.pickSign() === 1 ? 'left' : 'right'
      })
    case 'squirrel':
      return createSquirrelEffect({
        direction: context.pickSign()
      })
    case 'owl':
      return createOwlEffect({
        side: context.pickSign() === 1 ? 'left' : 'right'
      })
    case 'golden-chick':
      return createGoldenChickEffect({
        direction: context.pickSign()
      })
  }
}
