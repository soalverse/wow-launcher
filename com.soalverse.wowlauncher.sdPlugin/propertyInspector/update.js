// The last lines of the options: which version this is, and a button when there's a newer one. The same file in each Soalverse
// plugin. Give it a way to send messages to the plugin; it returns the function that handles the replies.
function showUpdates(send) {
  const add = (parent, tag, text = '') => { const item = document.createElement(tag); item.textContent = text; parent.append(item); return item; };
  const box = add(document.body, 'div');
  box.style.cssText = 'margin-top: 12px; padding-top: 10px; border-top: 1px solid #4a4a4a';
  const line = add(box, 'p');
  line.setAttribute('role', 'status');
  const update = add(box, 'button', 'Update');
  const go = add(box, 'button', 'Close and update');
  const cancel = add(box, 'button', 'Cancel');
  cancel.style.marginLeft = '6px';
  const show = (...buttons) => { for (const button of [update, go, cancel]) button.hidden = !buttons.includes(button); };
  const look = () => send({ type: 'update-status' });

  update.onclick = () => { line.textContent = 'The deck software will close for about 10 seconds, then open again. Your keys and settings stay as they are.'; show(go, cancel); };
  go.onclick = () => { line.textContent = 'Getting the new version...'; show(); send({ type: 'update-install' }); };
  cancel.onclick = look;
  show();
  look();

  return ({ type, version, latest, available, failed, reason }) => {
    if (type === 'updating') line.textContent = `Updating to ${version}. The deck software will be right back.`;
    if (type === 'update-failed') { line.textContent = reason; show(update); }
    if (type !== 'update') return;
    line.textContent = available ? `${failed ? `${failed} ` : ''}Version ${latest} is out. You have ${version}.` : latest ? `Version ${version}. You're up to date.` : `Version ${version}. Couldn't check for a newer one.`;
    show(...(available ? [update] : []));
  };
}
