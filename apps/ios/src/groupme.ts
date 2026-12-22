/**
 * Copy also opens GroupMe on the iPhone. The address is declared in Info.plist
 * (LSApplicationQueriesSchemes), which iPhone needs before an app may ask
 * whether GroupMe is installed. The logic and its tests are in @fieldbook/ui/groupme.
 */
import { registerPlugin } from '@capacitor/core';
import { groupMeBridge, type NativeGroupMe } from '@fieldbook/ui/groupme';

// The same native plugin the day sheets use (ios/App/App/FieldbookSheetsPlugin.swift).
export const phoneGroupMe = groupMeBridge(registerPlugin<NativeGroupMe>('FieldbookSheets'));
