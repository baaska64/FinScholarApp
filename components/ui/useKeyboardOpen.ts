import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/**
 * Whether the software keyboard is up.
 *
 * Gate a `KeyboardAvoidingView` on this (`enabled={open}`). With
 * `edgeToEdgeEnabled` in `app.json`, Android no longer resizes the window for
 * the keyboard, and an always-on avoiding view keeps a navigation-bar-high
 * pad after the keyboard closes — the sheet or button stays lifted off the
 * bottom with the tab bar showing underneath it.
 */
export function useKeyboardOpen(): boolean {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
        const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
        return () => {
            show.remove();
            hide.remove();
        };
    }, []);
    return open;
}
