// Preview only: checks the answers and says plainly that nothing was sent.
{
  const form = document.getElementById('intake'), done = document.getElementById('done');
  const say = (input, text) => { document.getElementById('e-' + input.name).textContent = text; input.setAttribute('aria-invalid', text ? 'true' : 'false'); return !text; };
  const check = input => say(input, !input.value.trim() ? (input.name === 'email' ? 'Add your email so she can reply.' : 'Add your name.') : input.type === 'email' && !input.checkValidity() ? 'This email looks incomplete. Check it has an @ and an ending like .com.' : '');
  const need = [form.elements.name, form.elements.email];
  need.forEach(i => i.addEventListener('input', () => { if (i.getAttribute('aria-invalid') === 'true') check(i); }));
  form.addEventListener('submit', e => {
    e.preventDefault(); done.textContent = '';
    const bad = need.filter(i => !check(i));
    if (bad.length) return bad[0].focus();
    done.textContent = 'This is a sample, so nothing was sent or saved. On the finished site, this would go to Yasemin.';
    form.reset(); done.focus();
  });
}
