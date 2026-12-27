export function withIVA(base){
  if(!Number.isSafeInteger(base)||base<0)throw Error('Importe base inválido');
  return base+Math.round(base*16/100);
}

// Prices are kept net in the editor. Apply IVA only after the promotion
// to the full unit (piece plus finish), then multiply by quantity.
export function publicProducts(products){
  return products.map(p=>{
    if(p.type!=='fixed')return p;
    const price=withIVA(Math.round(p.price*100));
    const originalPrice=withIVA(Math.round((p.originalPrice??p.price)*100));
    return {...p,price:price/100,originalPrice:originalPrice/100,variants:p.variants.map(v=>{
      const base_cents=Math.round(p.price*100)+Math.round(v.mod*100);
      return {...v,base_cents,mod:(withIVA(base_cents)-price)/100};
    })};
  });
}
