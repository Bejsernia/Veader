import { Easing } from 'react-native-reanimated';

export const motionEasing = Easing.out(Easing.cubic);
export const sheetExitEasing = Easing.in(Easing.quad);
export const motionSpring = { damping: 27, stiffness: 340, mass: 0.65, overshootClamping: true } as const;
