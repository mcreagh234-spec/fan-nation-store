(function(){
  const CART_KEY='ff_cart';
  const BUNDLES={
    "1":{qty:1,cents:7999},
    "2":{qty:2,cents:14398},
    "3":{qty:3,cents:20397}
  };
  const money=c=>'$'+(c/100).toFixed(2);
  const $=s=>document.querySelector(s);

  // team name -> image
  const slug=n=>n.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  const KNOWN={'dallas cowboys':'images/hero.jpg'};
  function teamImg(name){
    if(!name) return 'images/hero.jpg';
    const k=name.toLowerCase();
    if(KNOWN[k]) return KNOWN[k];
    const map={'carolina panthers':'panthers','philadelphia eagles':'eagles','san francisco 49ers':'49ers','buffalo bills':'bills','kansas city chiefs':'chiefs','new york giants':'giants','baltimore ravens':'ravens','seattle seahawks':'seahawks','cincinnati bengals':'bengals','chicago bears':'bears','atlanta falcons':'falcons','minnesota vikings':'vikings','arizona cardinals':'cardinals','cleveland browns':'browns','denver broncos':'broncos','detroit lions':'lions','los angeles chargers':'chargers','green bay packers':'packers','houston texans':'texans','indianapolis colts':'colts'};
    return map[k]?('images/team-'+map[k]+'.jpg'):'images/hero.jpg';
  }

  let cart; try{cart=JSON.parse(localStorage.getItem(CART_KEY))||{};}catch(e){cart={};}
  const b=BUNDLES[String(cart.bundle)]||BUNDLES["1"];
  const team=cart.team||'Dallas Cowboys';
  const size=cart.size||'Adult';
  const total=b.cents;

  // render summary
  $('#sumImg').src=teamImg(team);
  $('#sumImg').alt='Fan Nation NFL Mask — '+team;
  $('#sumTitle').textContent='Fan Nation NFL Mask'+(b.qty>1?' — '+b.qty+'-Pack':'');
  $('#sumMeta').textContent=team+' · '+size;
  $('#sumQty').textContent='Qty: '+b.qty;
  $('#sumAmt').textContent=money(total);
  $('#sumSub').textContent=money(total);
  $('#sumTotal').textContent=money(total);
  $('#payAmt').textContent=money(total);

  const msg=$('#coMsg'), payBtn=$('#payBtn');
  function showMsg(t,ok){msg.hidden=false;msg.textContent=t;msg.classList.toggle('ok',!!ok);}

  // Square Web Payments
  let payments=null, cardInput=null, cfg=null;
  function loadSquare(env){
    return new Promise((res,rej)=>{
      const s=document.createElement('script');
      s.src=env==='sandbox'?'https://sandbox.web.squarecdn.com/v1/square.js':'https://web.squarecdn.com/v1/square.js';
      s.onload=res;s.onerror=()=>rej(new Error('sdk'));document.head.appendChild(s);
    });
  }
  async function init(){
    try{
      const r=await fetch('/.netlify/functions/pay');
      if(!r.ok) throw new Error('cfg');
      cfg=await r.json();
    }catch(e){
      showMsg("Checkout isn't finished setting up yet — add your Square keys in Netlify to go live.");
      payBtn.disabled=true; return;
    }
    if(!cfg.applicationId||!cfg.locationId){
      showMsg("Checkout isn't finished setting up yet — add your Square keys in Netlify to go live.");
      payBtn.disabled=true; return;
    }
    try{
      await loadSquare(cfg.env);
      payments=window.Square.payments(cfg.applicationId,cfg.locationId);
      cardInput=await payments.card({style:{input:{color:'#15231a',fontSize:'16px',placeholderColor:'#8a96a6'},'.input-container':{borderColor:'#cfd8e6',borderRadius:'10px'},'.input-container.is-focus':{borderColor:'#ff2b3a'}}});
      await cardInput.attach('#card');
    }catch(e){
      showMsg('Could not load the secure card form. Please refresh and try again.');
      payBtn.disabled=true;
    }
  }

  async function pay(){
    if(!cardInput) return;
    const email=$('#email').value.trim();
    const first=$('#first').value.trim();
    if(!email||!first){ showMsg('Please add your email and name.'); return; }
    msg.hidden=true; payBtn.disabled=true; payBtn.textContent='Processing…';
    try{
      const result=await cardInput.tokenize({
        billingContact:{
          givenName:first, familyName:$('#last').value.trim(),
          addressLines:[$('#address').value.trim()],
          city:$('#city').value.trim(), state:$('#state').value.trim(),
          postalCode:$('#zip').value.trim(), countryCode:$('#country').value
        },
        amount:(total/100).toFixed(2), currencyCode:'USD',
        intent:'CHARGE', customerInitiated:true, sellerKeyedIn:false
      });
      if(result.status!=='OK'){ throw new Error('tokenize'); }
      const res=await fetch('/.netlify/functions/pay',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          cart:{bundle:cart.bundle||1,team,size},
          sourceId:result.token,
          verificationToken:result.details&&result.details.verificationToken,
          customer:{email,first,last:$('#last').value.trim(),address:$('#address').value.trim(),city:$('#city').value.trim(),state:$('#state').value.trim(),zip:$('#zip').value.trim(),country:$('#country').value}
        })
      });
      const data=await res.json();
      if(!res.ok||!data.ok){ showMsg(data.error||'Payment could not be processed.'); payBtn.disabled=false; payBtn.innerHTML='Pay <span id="payAmt">'+money(total)+'</span>'; return; }
      try{localStorage.removeItem(CART_KEY);}catch(e){}
      location.href='success.html?order='+encodeURIComponent(data.ref||'');
    }catch(e){
      showMsg('Please check your card details and try again.');
      payBtn.disabled=false; payBtn.innerHTML='Pay <span id="payAmt">'+money(total)+'</span>';
    }
  }

  payBtn.addEventListener('click',pay);
  init();
})();
