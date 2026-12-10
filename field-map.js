/* Schematic parcels only. Coordinates are illustration units. */
window.drawFieldMap = function (mount, plots, selected, onSelect) {
  const parcels = [
    ['167,92 288,60 312,137 192,163', 237,111],
    ['302,56 389,36 417,112 326,134', 360,86],
    ['411,43 526,69 508,148 433,117', 471,93],
    ['325,149 417,126 466,197 356,231', 388,175],
    ['193,178 308,151 336,231 225,255', 265,203],
    ['432,131 548,166 523,238 480,224', 497,182]
  ];
  const contours = Array.from({length: 26}, (_, i) => {
    const y = -165 + i * 19;
    return '<path d="M-60 '+y+' C75 '+(y-65)+' 111 '+(y+121)+' 227 '+(y+74)+' S363 '+(y+23)+' 484 '+(y+114)+' S661 '+(y+155)+' 790 '+(y+63)+'"/>';
  }).join('');
  mount.innerHTML = '<svg viewBox="0 0 710 300" role="group" aria-label="Schematic map of six selectable farm plots">' +
    '<defs><pattern id="sand" width="13" height="11" patternUnits="userSpaceOnUse"><circle cx="3" cy="2" r=".8" fill="#b7aa87" opacity=".43"/><circle cx="9" cy="7" r=".5" fill="#a59e7d" opacity=".35"/></pattern>' +
    '<pattern id="grove" width="8" height="9" patternTransform="rotate(-15)" patternUnits="userSpaceOnUse"><path d="M2 0V9" stroke="#50693e" stroke-width="1" opacity=".36"/><circle cx="2" cy="3" r="1.45" fill="#536e47" opacity=".52"/></pattern>' +
    '<pattern id="active-grove" width="8" height="9" patternTransform="rotate(-15)" patternUnits="userSpaceOnUse"><path d="M2 0V9" stroke="#d5e6a9" opacity=".45"/><circle cx="2" cy="3" r="1.4" fill="#d4e1a7" opacity=".70"/></pattern></defs>' +
    '<rect width="710" height="300" fill="#e8e3cd"/><g fill="none" stroke="#c6b99a" opacity=".62" stroke-width="1.05">'+contours+'</g>' +
    '<rect width="710" height="300" fill="url(#sand)"/>' +
    '<g fill="#d1d1b4" stroke="#bfc3a3" opacity=".78"><path d="m-14 90 106-27 20 49-107 30zM1 151l115-28 14 47-108 33zM540-10l87 21-13 51-87-23zM638 13l91 24-17 52-90-24zM598 197l112 30-21 63-108-31z"/></g>' +
    '<g fill="none"><path d="M-15 242Q85 185 137 189T317 143L420 118Q467 124 554 159T736 162" stroke="#c9bfa2" stroke-width="10"/>' +
    '<path d="M-15 242Q85 185 137 189T317 143L420 118Q467 124 554 159T736 162" stroke="#faf6e6" stroke-width="6"/>' +
    '<path d="M269 -26L319 142 372 306M-18 32Q65 52 119 92L179 172 220 292" stroke="#f9f4df" stroke-width="4"/>' +
    '<path d="M-20 285Q111 280 177 265T307 254Q387 252 451 239T586 250Q646 262 734 244" stroke="#b2baa5" stroke-width="8"/>' +
    '<path d="M-20 285Q111 280 177 265T307 254Q387 252 451 239T586 250Q646 262 734 244" stroke="#90b2a5" stroke-width="4"/></g>' +
    '<g font-family="Arial,sans-serif" font-size="8" fill="#716c55" letter-spacing="2"><text x="173" y="59" transform="rotate(-14 173 59)">FARM A</text><text x="518" y="113" transform="rotate(15 518 113)">FARM B</text><text x="268" y="274" transform="rotate(-8 268 274)">FARM C</text></g>' +
    parcels.map(([points,x,y],i) => {
      const {id,crop,farm}=plots[i], active=id===selected;
      return '<g class="parcel" tabindex="0" role="button" aria-label="Inspect '+farm+', '+id+', '+crop+'" aria-pressed="'+active+'" data-plot="'+id+'"><title>'+farm+' · '+id+' · '+crop+'</title>' +
        '<polygon points="'+points+'" fill="'+(active?'#4e704c':['#b9c396','#c0cba5','#b7bf96','#c4cda3','#b8c698','#b6c3a2'][i])+'" stroke="'+(active?'#274831':'#8e9d72')+'" stroke-width="'+(active?'3':'1.4')+'"/>' +
        '<polygon points="'+points+'" fill="url(#'+(active?'active-grove':'grove')+')"/>' +
        '<rect x="'+(x-32)+'" y="'+(y-14)+'" width="64" height="28" rx="5" fill="'+(active?'#244630':'#f6f6e9')+'"/>' +
        '<text text-anchor="middle" fill="'+(active?'#fff':'#3e5138')+'" font-family="Arial,sans-serif"><tspan x="'+x+'" y="'+(y-3)+'" font-size="8">'+id+'</tspan><tspan x="'+x+'" y="'+(y+8)+'" font-size="10" font-weight="700">'+crop+'</tspan></text></g>';
    }).join('') +
    '<g transform="translate(678 27)" fill="#485847" font-family="Arial,sans-serif" text-anchor="middle"><text y="0" font-weight="700" font-size="9">N</text><path d="m0 4-4 13 4-3 4 3z"/></g></svg>';
  for (const parcel of mount.querySelectorAll('.parcel')) {
    parcel.addEventListener('click', () => onSelect(parcel.dataset.plot));
    parcel.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(parcel.dataset.plot);
        mount.querySelector('[data-plot="'+parcel.dataset.plot+'"]').focus();
      }
    });
  }
};
