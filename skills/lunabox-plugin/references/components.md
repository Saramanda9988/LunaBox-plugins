# Native components

Run `lunabox-plugin list components` to find a primitive. `info Column` includes inherited layout fields. `info Image` resolves the layout fields it accepts. Check the specific component before attaching a layout property. Wrap controls in a `Box` or `Row` when they lack a desired property.

## Compose a view

Use `Column` for vertical layout, `Row` for horizontal layout, `Grid` for tiles and `Stack` for layers. Spacing tokens follow the host scale. Numeric layout values use device-independent pixels. Constrain a scroll area through its parent and give it `grow={1}` for the remaining height.

Use `<Text text={value} />` and `<Button label={caption} onPress={action} />`. Use `tone`, `surface` and named colors to follow light, dark and glass modes. Find icons with `lunabox-plugin search timer` or `list icons`. Only the bundled subset of MDI names is available. A manifest icon for the marketplace has separate file requirements.

## Input and dialogs

Give repeated SDK primitives a persistent TSX `key` based on record identity. Function calls can use `k`. Keys identify the host's input buffers. Changing one resets the field. For a custom component, pass the record ID as a normal prop and apply the key to the SDK primitive it returns. A key on the custom function itself can produce TS2322 and does not reset its hooks.

`Input` and `Textarea` debounce changes. For a save button that must see the most recent keystroke, give the field a key and include it in the button's `inputKeys`. Read the keyed text from the `onPress` argument. See `lunabox-plugin demo game-detail`.

Use `ctx.ui.confirm` for decisions and `ctx.ui.select` for single-choice prompts. For a custom dialog, show a `Box` with `modal` and `onClose`. The callback should clear the state that shows the dialog. Escape and a backdrop press both invoke it.

## Keep the tree small

A description tree allows 2,000 nodes, depth 64 and 64 KiB per string. Use pagination and a bounded window of visible messages. Prefer `Markdown` with `streaming` for partial replies and `CodeBlock` for source text. Avoid rebuilding a long list for every incoming token.

## Game artwork

Check `info HeroBanner`, `info NativeSlot` and `info game.detail.hero` together. A custom hero can reuse the native back button, cover, launch toolbar, tags and summary through the regions the host exposes. Forward `safeTop` to the hero and respect `blurNsfw` when displaying art. Use `fallbackSrc` and a size constraint when remote artwork may be missing.
