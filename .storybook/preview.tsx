import type { Preview } from '@storybook/react-vite';
import '@fontsource/unbounded/latin-700.css';
import '@fontsource/unbounded/latin-800.css';
import '@fontsource/hanken-grotesk/latin-500.css';
import '@fontsource/hanken-grotesk/latin-700.css';
import '../src/styles.css';
import './preview.css';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    backgrounds: { default: 'ink', values: [{ name: 'ink', value: '#12060a' }] },
    controls: { expanded: true },
  },
};
export default preview;
