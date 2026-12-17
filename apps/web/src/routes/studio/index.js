export function studioView({ $, guide, titleBar, visual, sunlight, insights, impactPanel, action }) {
  $('main').innerHTML =
    guide() +
    titleBar() +
    `<div class="workspace">${visual()}${sunlight()}<aside id="cooling-controls" class="panel controls"></aside></div>` +
    insights.bar() +
    impactPanel() +
    `
      <div class="bottom-grid">
      <section class="panel below chart"><div class="row"><h2>Hourly electricity use</h2><div class="legend"><span>Baseline</span><span>Plan</span></div></div><div id="curve"></div></section>
      <section class="panel below" id="advice"></section></div>
      <section id="schedule" class="panel below"></section>
      <div class="method-row"><span id="reference"></span>${action('baseline', 'Set plan as baseline', 'flag', 'textbtn')}</div>`;
}
