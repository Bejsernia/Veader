import { StyleSheet } from 'react-native';

// Both controls put the thumb center 15dp from the endpoints.
export const controlTrack = StyleSheet.create({
  rail: { height: 30, borderRadius: 15 },
  thumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
});
