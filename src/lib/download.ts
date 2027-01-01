export function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export function pickJson(): Promise<unknown> {
  return new Promise((done, fail) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json';
    input.onchange = () => { const f = input.files?.[0]; if (f) f.text().then((t) => done(JSON.parse(t))).catch(fail); };
    input.click();
  });
}
