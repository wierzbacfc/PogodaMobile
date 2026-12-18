import { registerRootComponent } from 'expo';
import App from './App';
import { registerAndroidWidgets } from './src/widgets/registerWidgets';

registerRootComponent(App);
registerAndroidWidgets();
