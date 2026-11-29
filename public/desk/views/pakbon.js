// De pakbon zelf: one customer's packing slip that is also the invoice, with the plant passport, as the customer sees it,
// and what Jan does with it (approve, the pdf, the mail, reopen). It belongs to Maandag, step 4: a click on a customer
// there opens it. The week's slips together (make, print, Outlook) are step 4 itself, Exact is step 5.
import { api, h, icon } from '../core.js';
import { slipPaper as paper, slipNext, slipActions } from '../slip.js';

let one = null;

export async function render(params, query) {
  const m = query.get('maandag');
  const x = await api(`/week/pakbonnen/klant/${params.klant}${m ? `?maandag=${m}` : ''}`);
  one = x;
  const ok = x.status === 'akkoord';
  return `<div class="page wk">
    <a class="back" href="#/maandag?maandag=${x.maandag}&deel=pakbon">${icon('back')}Maandag week ${x.week}, pakbonnen</a>
    <div class="ph"><div><p class="kick">${ok ? `Pakbon ${h(x.pakbon.nummer)} · akkoord` : x.status === 'wacht' ? 'Wacht nog' : 'Klaar voor akkoord'}</p><h1>${h(x.klant.naam)}</h1>
      <p>${ok ? 'Zo staat hij vast. Wijzigt de verdeling nog, heropen hem dan.' : 'Zo komt hij eruit te zien. De regels komen uit de verdeling van maandag.'}${x.reden ? ` ${h(x.reden)}` : ''}</p></div></div>
    ${x.gewijzigd ? `<div class="warnbox">${icon('warn')}<span>De verdeling van deze klant is gewijzigd na het akkoord. Heropen de pakbon en geef opnieuw akkoord.</span></div>` : ''}
    <div class="grid2 slip">
      ${paper(x)}
      <aside class="stack">
        <section class="panel"><header><h2>Wat nu</h2></header><div class="body stack" style="gap:10px">
          ${slipNext(x)}
        </div></section>
      </aside>
    </div>
  </div>`;
}

export const actions = { ...slipActions() };
