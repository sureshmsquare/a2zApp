import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Captures touch interactions anywhere in the tree to reset the inactivity timer
 * without intercepting or blocking child presses, inputs, or scroll gestures.
 */
export default function ActivityTracker({ onActivity, children }) {
  const handleTouch = () => {
    if (typeof onActivity === 'function') {
      onActivity();
    }
    return false;
  };

  return (
    <View style={styles.root} onStartShouldSetResponderCapture={handleTouch}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

