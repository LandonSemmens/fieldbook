/**
 * Copy also opens GroupMe on the iPhone. The address is declared in Info.plist
 * (LSApplicationQueriesSchemes), which iPhone needs before an app may ask
 * whether GroupMe is installed. The check is in @fieldbook/ui/groupme.
 */
import { App } from '@capacitor/app';
import { groupMeBridge } from '@fieldbook/ui/groupme';

export const phoneGroupMe = groupMeBridge(App);
