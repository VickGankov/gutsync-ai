// Public, fictional data only. Native disclosures also work without JavaScript.
export const firstVisit = (paid: boolean, available: number | null = null) => `
<section class="intro wide">
  <div class="pitch">
    <h1>What’s behind your <em>bloating?</em></h1>
    <p>Snap a meal, log how you feel, and see which foods show up before symptoms.</p>
    ${available ? `<div class="launch">
      <strong>Founding Annual · ${available} of 50 spots available</strong>
      <span>14 days free with a card, then $59 a year while subscribed. Standard annual plan $99. Cancel in Plan &amp; billing before the trial ends to avoid the charge.</span>
      <span>Some spots may be held at checkout. <a href="/terms">Offer terms</a></span>
      <a href="/auth?mode=signup&amp;next=/billing">Review trial →</a>
    </div>` : ""}
    <a class="btn" href="/auth">${available ? "Sign up free" : "Start free"} →</a>
    <small>${paid ? "Free plan" : "Free during beta"} · No card required</small>
  </div>
  <div class="example">
    <div class="sample">
      <b>✧ &nbsp; Sample insight</b>
      <h2>Lactose &amp; bloating</h2>
      <p>Bloating followed 6 of 9 meals with lactose, compared with 16% of other meals.</p>
      <details>
        <summary>Explore the demo</summary>
        <p>Sam’s fictional diary · 28 meals</p>
        <p>How often did Sam log bloating within six hours?</p>
        <label>With lactose · 6 of 9 (67%)<meter min="0" max="9" value="6">67%</meter></label>
        <label>Other meals · 3 of 19 (16%)<meter min="0" max="19" value="3">16%</meter></label>
        <details>
          <summary>See example meals</summary>
          <ul><li>Monday · Yogurt with berries<br>Bloating 2 hours later</li>
          <li>Tuesday · Latte and toast<br>No bloating logged</li>
          <li>Wednesday · Cereal with milk<br>Bloating 3 hours later</li></ul>
        </details>
        <p><strong>Limited evidence.</strong> Other ingredients may play a role. This pattern alone can’t tell Sam what caused the symptoms.</p>
        <a class="btn" href="/auth">Start my own log →</a>
      </details>
    </div>
  </div>
</section>`;

export const firstVisitStyle = `<style>
:root{color-scheme:dark;--bg:#111315;--fg:#faf7f2;--brand:#daf653;--brand-d:#daf653;--on-brand:#111315;--card:#202225;--line:#383a3d;--muted:#c1c2bd}
header.site{border:0;padding-top:8px}.logo{display:flex;gap:9px;align-items:center}
.logo:before{content:"";width:30px;height:30px;background:url(/favicon.svg) center/contain no-repeat}
.intro{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:32px;padding-block:46px}
.pitch .launch{border:1px solid #9fbe4f73;background:#cfed5610;border-radius:16px;padding:14px 16px;margin-bottom:16px}.launch strong{color:var(--brand);font-size:1.05rem}.pitch .launch span{display:block;color:#e4e2df;font-size:.86rem;margin-top:5px;line-height:1.4}.launch a{color:inherit;text-decoration:underline}
.pitch h1{font:400 clamp(42px,5.3vw,66px)/1.04 "DM Serif Display",Georgia,serif;letter-spacing:-.025em;margin:0}
.pitch em{color:var(--brand);font-style:normal}
.intro p{line-height:1.5;margin:12px 0 20px}.pitch p{color:#e4e2df;font-size:1.1rem}
.intro .btn{width:100%;text-align:center;border-radius:40px;font-size:1.12rem}
.pitch small{display:block;text-align:center;margin-top:8px;color:var(--muted)}
.example{background:linear-gradient(var(--bg),transparent 15%),url(/landing/yogurt.webp) center top/cover no-repeat;border-radius:22px;padding:260px 14px 14px}
.example:has(details[open]){padding-top:36px}
.sample{background:#1c1d20f7;border:1px solid #ffffff40;border-radius:22px;padding:18px}
.sample b{color:var(--brand);font-size:.8rem;text-transform:uppercase;letter-spacing:.09em}
.sample h2{font-size:1.7rem;margin:6px 0}.sample p{margin:6px 0 10px;font-size:1rem}
.sample summary{font-weight:600;color:var(--brand);cursor:pointer;padding:8px 0}
.sample meter{display:block;width:100%;height:20px;margin-bottom:10px}
.sample meter::-webkit-meter-optimum-value{background:var(--brand)}
.sample li{margin-bottom:8px}.sample ul{padding-left:20px}
@media(max-width:740px){
header.site nav a:not(:last-child){display:none}
.intro{display:block;padding:24px 18px 0}.pitch h1{font-size:clamp(36px,11.7vw,56px)}
.example{margin:0 -18px;border-radius:0;padding:clamp(145px,43vw,270px) 16px 18px}
.pitch p{font-size:1rem}.logo{font-size:1.25rem}
}
</style>`;
