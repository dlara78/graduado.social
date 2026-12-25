// Calculadora de costes del empleo de hogar · graduado.social
// ============================================================
// CONSTANTES — Normativa 2026
// ⚠ ACTUALIZAR ANUALMENTE: el SMI y las tablas TGSS cambian cada año
//   mediante Real Decreto publicado en el BOE (normalmente en enero-febrero).
//   Al actualizar: cambiar SMI_MENSUAL, SMI_HORA y los valores de la tabla TRAMOS.
// ============================================================
const SMI_MENSUAL = 1221.00;  // Salario Mínimo Interprofesional mensual (RD 126/2026)
const SMI_HORA    = 9.55;     // Tarifa horaria SMI (ya incluye prorrateo de pagas extra)
const HORAS_JORNADA_COMPLETA_MES = 160; // 40 h/semana × 4 semanas

// Tabla de tramos de cotización TGSS 2026 (Sistema Especial Hogar).
// Según la retribución mensual real, se asigna una base de cotización fija.
// El tramo 8 (Infinity) usa la retribución real como base (sin tope mínimo fijo).
const TRAMOS = [
  { max: 329.00,   base: 306.00 },   // Tramo 1
  { max: 510.00,   base: 436.00 },   // Tramo 2
  { max: 693.00,   base: 602.00 },   // Tramo 3
  { max: 877.00,   base: 785.00 },   // Tramo 4
  { max: 1061.00,  base: 970.00 },   // Tramo 5
  { max: 1242.00,  base: 1151.00 },  // Tramo 6
  { max: 1424.40,  base: 1424.40 },  // Tramo 7
  { max: Infinity, base: null },     // Tramo 8: base = retribución real
];

// Tipos de cotización por concepto, separados por tipo de contrato.
// Los porcentajes son los vigentes en el Régimen General (RDL 16/2022).
const TIPOS = {
  indefinido: {
    empl: { cc: 0.2360, cp: 0.0150, desempleo: 0.0550, mei: 0.0075, fogasa: 0.0020 },
    trab: { cc: 0.0470, desempleo: 0.0155, mei: 0.0015 },
  },
  temporal: {
    // En contrato temporal el tipo de desempleo es mayor (6,70% vs 5,50%)
    empl: { cc: 0.2360, cp: 0.0150, desempleo: 0.0670, mei: 0.0075, fogasa: 0.0020 },
    trab: { cc: 0.0470, desempleo: 0.0160, mei: 0.0015 },
  },
};

// Descuentos de la Seguridad Social para el Sistema Especial de Hogar:
// - Desempleo y FOGASA: 80% de bonificación sobre el tipo general
// - Contingencias comunes: 20% general, 45% si familia numerosa
const DESC_DESEMPLEO_FOGASA = 0.80;
const DESC_CC_GENERAL = 0.20;
const DESC_CC_FAMILIA  = 0.45;

// ============================================================
// ESTADO DE LA APLICACIÓN
// Guarda el modo activo de los controles UI y el último resultado calculado.
// ============================================================
let state = { horaMode: 'semana', pagoMode: 'monthly', entradaMode: 'horas', lastResult: null };

// ============================================================
// FUNCIONES DE FORMATO Y UTILIDAD
// ============================================================

// Formatea un número como importe en euros con 2 decimales (ej: "1.234,56 €")
const fmt    = (n) => n == null ? '—' : n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
// Formatea un número decimal como porcentaje (ej: 0.2360 → "23,60 %")
const fmtPct = (n) => (n * 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
// Formatea horas con 1 decimal (ej: "86,7")
const fmtH   = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Atajo para document.getElementById (evita repetir el nombre largo)
const $      = (id) => document.getElementById(id);

// Determina el tramo de cotización y la base correspondiente
// según la retribución mensual total de la trabajadora.
function getBaseCotizacion(retribucion) {
  for (let i = 0; i < TRAMOS.length; i++) {
    if (retribucion <= TRAMOS[i].max) {
      // Si la base es null (tramo 8), se usa la retribución real como base
      return { tramo: i + 1, base: TRAMOS[i].base ?? retribucion };
    }
  }
  return { tramo: 8, base: retribucion };
}

// ============================================================
// MOTOR DE CÁLCULO PRINCIPAL
// Recibe todos los datos del formulario y devuelve un objeto
// con todos los importes calculados (cuotas, neto, coste anual...).
// ============================================================
function calcular(inputs) {
  const { horas, horaMode, pagoMode, salarioMensual, pagasAnuales,
          especie, presencia, pernocta, tipoContrato,
          familiaNumerosa, mayor62, irpf } = inputs;

  // Convierte horas/semana a horas/mes (× 4)
  const horasMes = horaMode === 'semana' ? horas * 4 : horas;

  // Calcula el salario base y la parte de pagas extras por mes
  let salarioBase, pagasMes;
  if (pagoMode === 'hourly') {
    // Modo horario: la tarifa SMI ya incluye las pagas prorrateadas
    salarioBase = horasMes * SMI_HORA;
    pagasMes    = 0;
  } else {
    // Modo mensual: las pagas son un importe separado dividido entre 12
    salarioBase = salarioMensual;
    pagasMes    = pagasAnuales / 12;
  }

  // Retribución total = todo lo que percibe la trabajadora (base cotización)
  const retribucionTotal = salarioBase + pagasMes + especie + presencia + pernocta;
  const { tramo, base } = getBaseCotizacion(retribucionTotal);

  // ── Cálculo de tipos efectivos del empleador, aplicando bonificaciones ──

  // Porcentaje de bonificación en contingencias comunes según si hay familia numerosa
  const ccBon = familiaNumerosa ? DESC_CC_FAMILIA : DESC_CC_GENERAL;
  // Tipo efectivo de CC para el empleador (después de aplicar la bonificación)
  let ccEmplTipo = TIPOS[tipoContrato].empl.cc * (1 - ccBon);
  // Si la trabajadora tiene 62 o más años, reducción adicional del 75%
  if (mayor62) ccEmplTipo *= 0.25;

  // Tipos efectivos de desempleo y FOGASA (con bonificación del 80%)
  const desempleoEmplNeto = TIPOS[tipoContrato].empl.desempleo * (1 - DESC_DESEMPLEO_FOGASA);
  const fogasaEmplNeto    = TIPOS[tipoContrato].empl.fogasa    * (1 - DESC_DESEMPLEO_FOGASA);
  const cpEmplTipo        = TIPOS[tipoContrato].empl.cp;
  const meiEmplTipo       = TIPOS[tipoContrato].empl.mei;

  // ── Cuotas en euros del empleador (tipo × base) ──
  const ccEmpl     = base * ccEmplTipo;
  const cpEmpl     = base * cpEmplTipo;
  const desEmpl    = base * desempleoEmplNeto;
  const meiEmpl    = base * meiEmplTipo;
  const fogasaEmpl = base * fogasaEmplNeto;
  const cuotaEmpl  = ccEmpl + cpEmpl + desEmpl + meiEmpl + fogasaEmpl; // Total empleador

  // ── Cuotas en euros de la trabajadora ──
  const ccTrab    = base * TIPOS[tipoContrato].trab.cc;
  const desTrab   = base * TIPOS[tipoContrato].trab.desempleo;
  const meiTrab   = base * TIPOS[tipoContrato].trab.mei;
  const cuotaTrab = ccTrab + desTrab + meiTrab; // Total trabajadora

  // Cuota total SS (la que se domicilia en cuenta: empleador + trabajadora)
  const cuotaTotal = cuotaEmpl + cuotaTrab;

  // ── IRPF y salario neto ──
  const irpfPct     = irpf / 100;
  const irpfMensual = salarioBase * irpfPct;
  // Neto sin pagas: lo que recibe la trabajadora en los meses normales
  const netoSin     = salarioBase - irpfMensual - cuotaTrab;
  // Neto con pagas: media mensual si se prorratean las pagas (o en modo horario coincide con netoSin)
  const netoCon     = salarioBase + pagasMes - irpfMensual - cuotaTrab;
  const netoMensual = netoSin; // alias para compatibilidad con exportaciones

  // Salario bruto con y sin prorrateo de pagas (para mostrar las dos cifras al cliente)
  const brutoSin = salarioBase;
  const brutoCon = salarioBase + pagasMes; // en modo horario pagasMes es 0

  // ── Proyección de costes ──
  const costeMensualEmpl = salarioBase + pagasMes + cuotaEmpl;
  // En modo horario no hay pagas separadas (ya incluidas en la tarifa hora)
  const salariosAnuales  = pagoMode === 'hourly' ? salarioBase * 12 : salarioBase * 12 + pagasAnuales;
  const cuotasAnuales    = cuotaEmpl * 12;
  const costeAnual       = salariosAnuales + cuotasAnuales;

  // Devuelve todos los valores necesarios para renderizar los resultados
  return {
    horasMes, salarioBase, pagasMes, especie, presencia, pernocta,
    retribucionTotal, tramo, base,
    ccEmplTipo, cpEmplTipo, desempleoEmplNeto, meiEmplTipo, fogasaEmplNeto,
    ccBon, familiaNumerosa, mayor62,
    ccEmpl, cpEmpl, desEmpl, meiEmpl, fogasaEmpl, cuotaEmpl,
    ccTrab, desTrab, meiTrab, cuotaTrab,
    cuotaTotal, costeMensualEmpl,
    irpf, irpfMensual, netoSin, netoCon, netoMensual,
    brutoSin, brutoCon,
    salariosAnuales, cuotasAnuales, costeAnual,
    tipoContrato, pagoMode,
  };
}

// ============================================================
// MODO DE ENTRADA — cambia qué sección de inputs se muestra
// ============================================================
function setEntradaMode(mode) {
  state.entradaMode = mode;
  document.querySelectorAll('.entrada-tab').forEach((b, i) => {
    b.classList.toggle('active',
      (i===0&&mode==='horas')||(i===1&&mode==='bruto')||(i===2&&mode==='neto'));
  });
  $('entrada-horas-section').hidden = mode !== 'horas';
  $('entrada-bruto-group').hidden   = mode !== 'bruto';
  $('entrada-neto-group').hidden    = mode !== 'neto' ;
  $('pagas-modo-group').hidden      = !(mode === 'bruto' || mode === 'neto');
  recalcular();
}

// ============================================================
// CÁLCULO INVERSO: dado un neto deseado, encuentra el bruto
// usando búsqueda binaria (converge en ~50 iteraciones)
// ============================================================
function findBrutoFromNeto(netoTarget, irpf, tipoContrato, pagasProrrateadas) {
  const irpfRate = irpf / 100;
  const t = TIPOS[tipoContrato].trab;
  const trabRate = t.cc + t.desempleo + t.mei;
  let lo = netoTarget * 0.85;
  let hi = Math.max(netoTarget * 3, SMI_MENSUAL * 2);
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    // Con pagas prorrateadas el bruto ya las incluye → no se suma pagasMes a la retribución
    const pagasMes = pagasProrrateadas ? 0 : (mid * 2) / 12;
    const { base } = getBaseCotizacion(mid + pagasMes);
    const cuotaTrab = base * trabRate;
    const netoCalc  = mid - mid * irpfRate - cuotaTrab;
    if (Math.abs(netoCalc - netoTarget) < 0.005) break;
    if (netoCalc < netoTarget) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// ============================================================
// RECALCULAR — Lee los valores del formulario y actualiza la UI
// Se llama cada vez que el usuario cambia cualquier campo (oninput/onchange).
// ============================================================
function recalcular() {
  // Campos comunes a todos los modos
  const especie        = parseFloat($('especie').value)   || 0;
  const presencia      = parseFloat($('presencia').value) || 0;
  const pernocta       = parseFloat($('pernocta').value)  || 0;
  const tipoContrato   = $('tipoContrato').value;
  const familiaNumerosa = $('familiaNumerosa').checked;
  const mayor62        = $('mayor62').checked;
  const irpf           = parseFloat($('irpf').value)      || 0;

  let calcInputs;

  if (state.entradaMode === 'horas') {
    // ── Modo por horas (comportamiento original) ──
    const horas          = parseFloat($('horas').value)          || 0;
    const salarioMensual = parseFloat($('salarioMensual').value)  || 0;
    const pagasAnuales   = parseFloat($('pagasAnuales').value)    || 0;
    if (horas <= 0) return;
    calcInputs = {
      horas, horaMode: state.horaMode, pagoMode: state.pagoMode,
      salarioMensual, pagasAnuales, especie, presencia, pernocta,
      tipoContrato, familiaNumerosa, mayor62, irpf,
    };
    // Aviso si salario mensual está por debajo del SMI proporcional
    if (state.pagoMode === 'monthly') {
      const horasMes   = state.horaMode === 'semana' ? horas * 4 : horas;
      const proporcion = Math.min(horasMes / HORAS_JORNADA_COMPLETA_MES, 1);
      const smiMinimo  = SMI_MENSUAL * proporcion;
      const warn = Math.round(salarioMensual * 100) < Math.round(smiMinimo * 100);
      $('salarioHint').className   = warn ? 'hint warn' : 'hint';
      $('salarioHint').textContent = `SMI 2026 proporcional: ${smiMinimo.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})} €/mes${warn ? ' ⚠ Por debajo del SMI' : ''}`;
    }

  } else if (state.entradaMode === 'bruto') {
    // ── Modo por salario bruto ──
    const bruto = parseFloat($('entradaBruto').value) || 0;
    if (bruto <= 0) return;
    const prorr = $('pagasModo').value === 'prorrateadas';
    // Con pagas prorrateadas: el bruto es "todo incluido" → horas al SMI_HORA
    // Con pagas separadas:    el bruto es la base mensual → horas proporcionales al SMI mensual
    const horasMes     = prorr ? bruto / SMI_HORA : (bruto / SMI_MENSUAL) * HORAS_JORNADA_COMPLETA_MES;
    const pagasAnuales = prorr ? 0 : bruto * 2;
    calcInputs = {
      horas: horasMes / 4, horaMode: 'semana', pagoMode: 'monthly',
      salarioMensual: bruto, pagasAnuales,
      especie, presencia, pernocta, tipoContrato, familiaNumerosa, mayor62, irpf,
    };
    $('entradaBrutoHint').textContent =
      `Equivale a ${fmtH(horasMes)} h/mes · ${fmtH(horasMes/4)} h/sem` +
      (prorr ? ' (tarifa SMI 9,55 €/h, pagas incluidas)' : ' (al SMI mensual, pagas separadas)');

  } else if (state.entradaMode === 'neto') {
    // ── Modo por salario neto (cálculo inverso iterativo) ──
    const neto = parseFloat($('entradaNeto').value) || 0;
    if (neto <= 0) return;
    const prorr        = $('pagasModo').value === 'prorrateadas';
    const bruto        = findBrutoFromNeto(neto, irpf, tipoContrato, prorr);
    const horasMes     = prorr ? bruto / SMI_HORA : (bruto / SMI_MENSUAL) * HORAS_JORNADA_COMPLETA_MES;
    const pagasAnuales = prorr ? 0 : bruto * 2;
    calcInputs = {
      horas: horasMes / 4, horaMode: 'semana', pagoMode: 'monthly',
      salarioMensual: bruto, pagasAnuales,
      especie, presencia, pernocta, tipoContrato, familiaNumerosa, mayor62, irpf,
    };
    $('entradaNetoHint').textContent =
      `Bruto necesario: ${fmt(bruto)} · ${fmtH(horasMes)} h/mes · ${fmtH(horasMes/4)} h/sem` +
      (prorr ? ' (pagas incluidas)' : ' (pagas separadas)');
  }

  const r = calcular(calcInputs);
  state.lastResult = r;
  renderResults(r);
}

// ============================================================
// RENDERIZAR RESULTADOS — Actualiza el DOM con los valores calculados
// Recibe el objeto devuelto por calcular() y lo vuelca en la pantalla.
// ============================================================
function renderResults(r) {
  // ─── Sección cliente (visible para el empleador) ───
  $('r-brutoSin').textContent    = fmt(r.brutoSin);
  $('r-brutoCon').textContent    = fmt(r.brutoCon);
  $('r-irpfPct').textContent     = r.irpf.toLocaleString('es-ES', {minimumFractionDigits:0,maximumFractionDigits:2});
  $('r-irpfAmount').textContent  = '−' + fmt(r.irpfMensual);
  $('r-cuotaTrabDed').textContent = '−' + fmt(r.cuotaTrab);
  $('r-netoSin').textContent     = fmt(r.netoSin);
  $('r-netoCon').textContent     = fmt(r.netoCon);
  $('r-base2').textContent       = fmt(r.base);
  $('r-tramo2').textContent      = 'Tramo ' + r.tramo;
  $('r-cuotaCuenta').textContent = fmt(r.cuotaTotal);

  // ─── Sección profesional (desglose técnico) ───
  $('r-horas').textContent       = fmtH(r.horasMes) + ' h';
  $('r-horasSub').textContent    = r.pagoMode === 'hourly' ? `× ${SMI_HORA.toFixed(2).replace('.',',')} €/h` : 'pactadas/mes';
  $('r-retribucion').textContent = fmt(r.retribucionTotal);
  $('r-base').textContent        = fmt(r.base);
  $('r-tramo').textContent       = 'Tramo ' + r.tramo;

  // Textos de las badges de bonificación (se insertan dentro del HTML de la tabla)
  const bonCC = r.familiaNumerosa ? '−45%' : '−20%';
  const bon62 = r.mayor62 ? '<span class="bon-badge">+75%</span>' : '';

  // Construye las filas de la tabla de cotización como HTML dinámico
  const rows = [
    { concepto: `Contingencias comunes <span class="bon-badge">${bonCC}</span>${bon62}`, et: r.ccEmplTipo, ee: r.ccEmpl, tt: TIPOS[r.tipoContrato].trab.cc, te: r.ccTrab },
    { concepto: 'Contingencias profesionales', et: r.cpEmplTipo, ee: r.cpEmpl, tt: null, te: null }, // La trabajadora no cotiza por contingencias profesionales
    { concepto: 'Desempleo <span class="bon-badge">−80%</span>', et: r.desempleoEmplNeto, ee: r.desEmpl, tt: TIPOS[r.tipoContrato].trab.desempleo, te: r.desTrab },
    { concepto: 'MEI', et: r.meiEmplTipo, ee: r.meiEmpl, tt: TIPOS[r.tipoContrato].trab.mei, te: r.meiTrab }, // Mecanismo de Equidad Intergeneracional
    { concepto: 'FOGASA <span class="bon-badge">−80%</span>', et: r.fogasaEmplNeto, ee: r.fogasaEmpl, tt: null, te: null }, // Solo cotiza el empleador
  ];

  let html = '';
  rows.forEach(row => {
    // null en tt/te significa que ese concepto no aplica a esa parte (muestra '—')
    html += `<tr><td>${row.concepto}</td><td>${fmtPct(row.et)}</td><td>${fmt(row.ee)}</td><td>${row.tt != null ? fmtPct(row.tt) : '—'}</td><td>${row.te != null ? fmt(row.te) : '—'}</td></tr>`;
  });
  // Filas de totales con estilos especiales
  html += `<tr class="subtotal-row"><td>TOTAL CUOTA SS MENSUAL</td><td></td><td>${fmt(r.cuotaEmpl)}</td><td></td><td>${fmt(r.cuotaTrab)}</td></tr>`;
  html += `<tr class="total-row"><td colspan="3">CUOTA TOTAL (empleador + trabajadora)</td><td colspan="2">${fmt(r.cuotaTotal)}</td></tr>`;
  $('cot-tbody').innerHTML = html;

  // Cajas de coste y proyección anual
  $('r-costeEmpleador').textContent = fmt(r.costeMensualEmpl);
  $('r-cuotaTotal').textContent     = fmt(r.cuotaTotal);
  $('r-salariosAnuales').textContent = fmt(r.salariosAnuales);
  $('r-cuotasAnuales').textContent   = fmt(r.cuotasAnuales);
  $('r-costeAnual').textContent      = fmt(r.costeAnual);

  // Actualiza el cuadro de texto plano con el resumen copiable
  $('resumenTexto').value = generarResumenTexto(r);
}

// ============================================================
// RESUMEN EN TEXTO PLANO
// Genera un bloque de texto limpio, sin HTML, para copiar en emails.
// ============================================================
function generarResumenTexto(r) {
  const enHoras = state.entradaMode === 'horas';
  const hModo  = enHoras && state.horaMode === 'mes' ? 'mes' : 'sem.';
  const hInput = enHoras ? (parseFloat($('horas').value) || 0) : r.horasMes / 4;
  const contrato = r.tipoContrato === 'indefinido' ? 'Indefinido / Fijo-discontinuo' : 'Temporal';
  const bonDesc = r.familiaNumerosa ? ' · Familia numerosa' : '';
  const bon62   = r.mayor62 ? ' · Trabajadora ≥62 años' : '';

  const col = (label, value, width = 32) => label.padEnd(width) + value;

  return [
    'COSTES EMPLEO DE HOGAR — José David Lara Rosa, Graduado Social (graduado.social)',
    'Fecha: ' + new Date().toLocaleDateString('es-ES', {day:'2-digit', month:'2-digit', year:'numeric'}),
    '',
    'Jornada : ' + fmtH(hInput) + ' h/' + hModo + ' (' + fmtH(r.horasMes) + ' h/mes)',
    'Contrato: ' + contrato + bonDesc + bon62,
    r.pagoMode === 'monthly'
      ? 'Modalidad: Salario mensual fijo'
      : 'Modalidad: Por horas (SMI ' + SMI_HORA.toFixed(2).replace('.',',') + ' €/h)',
    '',
    '── SALARIO ──────────────────────────────',
    col('Bruto sin pagas:', fmt(r.brutoSin)),
    col('Bruto con pagas:', fmt(r.brutoCon)),
    col('- Retención IRPF (' + r.irpf + '%):', '-' + fmt(r.irpfMensual)),
    col('- Cuota SS trabajadora:', '-' + fmt(r.cuotaTrab)),
    col('NETO sin pagas (mensual):', fmt(r.netoSin)),
    col('NETO con pagas (media):', fmt(r.netoCon)),
    '',
    '── SEGURIDAD SOCIAL (mensual) ───────────',
    col('Base cotización:', fmt(r.base) + ' (Tramo ' + r.tramo + ')'),
    col('Cuota empleador:', fmt(r.cuotaEmpl)),
    col('Cuota trabajadora:', fmt(r.cuotaTrab)),
    col('TOTAL a domiciliar:', fmt(r.cuotaTotal)),
    '',
    '── COSTE TOTAL EMPLEADOR ────────────────',
    col('Coste mensual:', fmt(r.costeMensualEmpl)),
    col('Coste anual:', fmt(r.costeAnual)),
    '',
    'Normativa: RD 126/2026 (SMI 2026) · TGSS 2026 · RDL 16/2022',
    'Cálculo orientativo. Verificar con la TGSS o con un Graduado Social.',
  ].join('\n');
}

// Copia el resumen al portapapeles y muestra confirmación visual brevemente
async function copiarResumen() {
  const texto = $('resumenTexto').value;
  if (!texto || texto === 'Introduce los datos para ver el resumen.') return;
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    // Fallback para navegadores sin API de portapapeles
    $('resumenTexto').select();
    document.execCommand('copy');
  }
  const btn = $('btnCopiar');
  btn.classList.add('copiado');
  btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Copiado';
  setTimeout(() => {
    btn.classList.remove('copiado');
    btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg> Copiar';
  }, 2000);
}

// ============================================================
// CONTROLES DE LA INTERFAZ
// ============================================================

// Cambia entre introducir horas por semana o por mes.
// Actualiza el estado, los botones activos, la unidad y el texto de ayuda.
function setHoraMode(mode) {
  state.horaMode = mode;
  // Marca como activa la pestaña correcta (índice 0 = semana, 1 = mes)
  document.querySelectorAll('.hora-tab').forEach((b, i) => {
    b.classList.toggle('active', (i === 0 && mode === 'semana') || (i === 1 && mode === 'mes'));
  });
  $('horaUnit').textContent = mode === 'semana' ? 'h/semana' : 'h/mes';
  const horas = parseFloat($('horas').value) || 0;
  const horasMes  = mode === 'semana' ? horas * 4 : horas;
  const horasSem  = mode === 'semana' ? horas : horas / 4;
  // Actualiza el hint mostrando la equivalencia en la otra unidad
  $('horasHint').textContent = mode === 'semana'
    ? `≈ ${fmtH(horasMes)} horas/mes · Jornada completa = 40 h/sem · 160 h/mes`
    : `≈ ${fmtH(horasSem)} horas/semana · Jornada completa = 160 h/mes`;
  recalcular();
}

// Cambia entre retribución por horas y salario mensual fijo.
// Muestra u oculta los campos de salario y pagas, y rellena valores mínimos.
function setPago(mode) {
  state.pagoMode = mode;
  // Actualiza el estilo visual de las opciones de radio
  $('opt-hourly').classList.toggle('selected', mode === 'hourly');
  $('opt-monthly').classList.toggle('selected', mode === 'monthly');
  // Muestra u oculta los campos de salario mensual y pagas extra
  $('salario-group').hidden = mode !== 'monthly';
  $('pagas-group').hidden   = mode !== 'monthly';
  if (mode === 'monthly') {
    // Al cambiar a mensual, precarga el SMI proporcional a la jornada actual
    const horas = parseFloat($('horas').value) || 0;
    const horasMes = state.horaMode === 'semana' ? horas * 4 : horas;
    const prop = Math.min(horasMes / HORAS_JORNADA_COMPLETA_MES, 1);
    const sal = (Math.ceil(SMI_MENSUAL * prop * 100) / 100).toFixed(2);
    $('salarioMensual').value = sal;
    $('pagasAnuales').value   = (parseFloat(sal) * 2).toFixed(2); // Por defecto: 2 pagas iguales al salario mensual
  }
  recalcular();
}

// Invierte el estado de un checkbox y actualiza el estilo visual del contenedor.
// Se usa para las bonificaciones (familia numerosa, trabajadora ≥ 62 años).
function toggleCheck(id) {
  const el = $(id);
  el.checked = !el.checked;
  // Determina el ID del contenedor para añadir/quitar la clase 'active'
  $(`check-${id === 'familiaNumerosa' ? 'familia' : 'mayor62'}`).classList.toggle('active', el.checked);
  recalcular();
}

// ============================================================
// MODAL (ventana emergente)
// ============================================================
function showModal(title, body) { $('modal-title').innerHTML = title; $('modal-body').innerHTML = body; $('modal').classList.add('open'); }
function closeModal() { $('modal').classList.remove('open'); }

// ============================================================
// EXPORTAR A PDF
// Genera un documento PDF completo usando jsPDF + autoTable.
// La fuente Helvetica de jsPDF solo cubre Latin-1 y falla con €, tildes,
// guiones tipograficos, etc. Se carga DejaVu Sans (cobertura Unicode completa)
// desde CDN la primera vez; el navegador la cachea para exportaciones siguientes.
// ============================================================

// Genera el nombre base del fichero exportado.
// Formato: YYYYMMDDHHmm_Costes Empleada de Hogar a XX h
function nombreFichero() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ts = String(d.getFullYear()) + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes());
  const enHoras = state.entradaMode === 'horas';
  const rawHoras = enHoras ? (parseFloat($('horas').value) || 0) : (state.lastResult ? state.lastResult.horasMes / 4 : 0);
  const unidad = enHoras && state.horaMode === 'mes' ? 'h mes' : 'h semana';
  return ts + '_Costes Empleada de Hogar a ' + fmtH(rawHoras) + ' ' + unidad;
}


// Carga bajo demanda de las librerías de exportación (alojadas en graduado.social, sin CDN externos)
const loadedScripts = {};
function loadScripts(urls) {
  return urls.reduce((p, url) => p.then(() => loadedScripts[url] || (loadedScripts[url] = new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = url; s.onload = ok;
    s.onerror = () => { delete loadedScripts[url]; ko(new Error(url)); };
    document.head.appendChild(s);
  }))), Promise.resolve());
}

// Almacena las fuentes TTF ya descargadas en Base64 para no volver a pedirlas
const pdfFontCache = {};

async function loadPDFFont(filename, url) {
  if (pdfFontCache[filename]) return pdfFontCache[filename];
  const resp = await fetch(url);
  const buf  = await resp.arrayBuffer();
  // Convierte el buffer binario a Base64 para que jsPDF pueda registrarlo
  const b64  = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
  return (pdfFontCache[filename] = b64);
}

async function exportPDF() {
  if (!state.lastResult) { alert('Introduce los datos primero.'); return; }
  try { await loadScripts(['/assets/vendor/jspdf.umd.min.js', '/assets/vendor/jspdf.plugin.autotable.min.js']); }
  catch (e) { alert('No se pudo cargar el generador de PDF. Inténtalo de nuevo.'); return; }

  const { jsPDF } = window.jspdf;
  const r = state.lastResult;
  // Nuevo documento A4 en milimetros
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Descarga e instala DejaVu Sans (normal + negrita) para soporte UTF-8 completo.
  // Si la red no esta disponible se cae a Helvetica (puede fallar con caracteres especiales).
  let F = 'helvetica';
  try {
    const CDN = '/assets/vendor/fonts/';
    const [nb64, bb64] = await Promise.all([
      loadPDFFont('DejaVuSans.ttf',      CDN + 'DejaVuSans.ttf'),
      loadPDFFont('DejaVuSans-Bold.ttf', CDN + 'DejaVuSans-Bold.ttf'),
    ]);
    doc.addFileToVFS('DejaVuSans.ttf',      nb64);
    doc.addFont('DejaVuSans.ttf',      'DejaVuSans', 'normal');
    doc.addFileToVFS('DejaVuSans-Bold.ttf', bb64);
    doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
    doc.setFont('DejaVuSans', 'normal');
    F = 'DejaVuSans';
  } catch(e) {
    console.warn('No se pudo cargar DejaVu Sans, usando Helvetica:', e);
  }

  // Paleta de colores en formato RGB para jsPDF
  const navy = [0, 69, 138], gold = [0, 93, 185], white = [255,255,255], gray = [85, 86, 90];

  // -- Cabecera del PDF --
  doc.setFillColor(...navy);
  doc.rect(0, 0, 210, 28, 'F'); // Rectangulo azul marino que ocupa el ancho completo
  doc.setTextColor(...white);
  doc.setFontSize(16); doc.setFont(F, 'bold');
  doc.text('José David Lara Rosa', 14, 12);
  doc.setFontSize(9); doc.setFont(F, 'normal');
  doc.text('Graduado Social · Colegiado n.º 1351 · graduado.social', 14, 18);
  doc.setFontSize(10);
  doc.text('Informe de costes · Empleo de hogar', 14, 24.5);
  doc.setFontSize(8);
  // Fecha actual en formato largo (ej: "6 de junio de 2026")
  doc.text(new Date().toLocaleDateString('es-ES', {day:'2-digit',month:'long',year:'numeric'}), 196, 10, {align:'right'});
  doc.text('SMI 2026 · Tablas TGSS 2026', 196, 16, {align:'right'});
  // Linea dorada decorativa bajo la cabecera
  doc.setFillColor(...gold);
  doc.rect(0, 28, 210, 2, 'F');

  let y = 36; // Cursor vertical: posicion Y donde empieza el contenido

  // -- Bloque cliente: salario bruto y neto --
  doc.setTextColor(...navy);
  doc.setFontSize(12); doc.setFont(F, 'bold');
  doc.text('Resumen para el empleador/a', 14, y); y += 7;

  doc.autoTable({
    startY: y,
    head: [['SALARIO BRUTO', '']],
    body: [
      ['Sin pagas prorrateadas', fmt(r.brutoSin)],           // índice 0
      ['Con pagas prorrateadas (media mensual)', fmt(r.brutoCon)], // índice 1
      ['SALARIO NETO APROX. (EN MANO)', ''],                 // índice 2 — separador de sección
      ['- Retención IRPF (' + r.irpf + '%)', '-' + fmt(r.irpfMensual)], // índice 3
      ['- Cuota Seguridad Social trabajadora', '-' + fmt(r.cuotaTrab)],  // índice 4
      ['NETO sin pagas (mensual)', fmt(r.netoSin)],           // índice 5
      ['NETO con pagas (media mensual)', fmt(r.netoCon)],     // índice 6
    ],
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: [3, 5], font: F },
    columnStyles: {
      0: { cellWidth: 120, textColor: gray },
      1: { cellWidth: 60, halign: 'right', fontStyle: 'bold', textColor: navy },
    },
    didParseCell: (data) => {
      if (data.section === 'head') { // Cabecera "SALARIO BRUTO": fondo azul marino
        data.cell.styles.fillColor   = navy;
        data.cell.styles.textColor   = white;
        data.cell.styles.fontStyle   = 'bold';
        data.cell.styles.fontSize    = 9;
        data.cell.styles.cellPadding = [3,5];
      }
      if (data.section === 'body' && data.row.index === 2) { // Separador "SALARIO NETO APROX.": mismo estilo que cabecera
        data.cell.styles.fillColor   = navy;
        data.cell.styles.textColor   = white;
        data.cell.styles.fontStyle   = 'bold';
        data.cell.styles.fontSize    = 9;
        data.cell.styles.cellPadding = [3,5];
      }
      if (data.row.index === 3 || data.row.index === 4) { // Deducciones: rojo
        data.cell.styles.textColor = [220, 38, 38];
      }
      if (data.row.index === 5) { // Neto sin pagas: verde claro
        data.cell.styles.fillColor = [220, 252, 231];
        data.cell.styles.textColor = [22, 101, 52];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize  = 11;
      }
      if (data.row.index === 6) { // Neto con pagas: verde más intenso
        data.cell.styles.fillColor = [187, 247, 208];
        data.cell.styles.textColor = [20, 83, 45];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize  = 12;
      }
    },
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 6; // Avanza el cursor al final de la tabla

  // -- Caja de SS: fondo azul marino con la cuota domiciliada --
  doc.setFillColor(...navy);
  doc.roundedRect(14, y, 182, 26, 3, 3, 'F'); // Rectangulo redondeado
  doc.setTextColor(...white);
  doc.setFontSize(8); doc.setFont(F, 'normal');
  doc.text('SEGURIDAD SOCIAL · CARGO MENSUAL EN CUENTA BANCARIA', 18, y + 7);
  doc.setFontSize(9);
  doc.text('Base de cotización: ' + fmt(r.base) + '   Tramo ' + r.tramo, 18, y + 13);
  doc.setFontSize(8); doc.setTextColor(156, 195, 238);
  doc.text('CUOTA MENSUAL:', 18, y + 21);
  doc.setFontSize(18); doc.setFont(F, 'bold'); doc.setTextColor(156, 195, 238);
  doc.text(fmt(r.cuotaTotal), 60, y + 22);
  doc.setFontSize(8); doc.setFont(F, 'normal'); doc.setTextColor(200, 200, 200);
  doc.text('cargo domiciliado (empleador + trabajadora)', 196, y + 22, {align:'right'});
  y += 34;

  // -- Separador de seccion profesional --
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 6, 'F');
  doc.setTextColor(...gray);
  doc.setFontSize(8); doc.setFont(F, 'bold');
  doc.text('INFORMACIÓN ADICIONAL PARA EL PROFESIONAL', 105, y + 4.2, {align:'center'});
  y += 10;

  // -- Chips de resumen (horas, base cotizacion, tipo contrato) --
  doc.autoTable({
    startY: y,
    body: [
      ['Horas/mes', fmtH(r.horasMes) + ' h', 'Retribución total', fmt(r.retribucionTotal)],
      ['Base cotización', fmt(r.base) + ' (Tramo ' + r.tramo + ')', 'Tipo contrato', r.tipoContrato === 'indefinido' ? 'Indefinido / Fijo-disc.' : 'Temporal'],
    ],
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 3, font: F },
    columnStyles: {
      0: { fontStyle:'bold', textColor:gray, cellWidth:40 },
      1: { textColor:navy, fontStyle:'bold', cellWidth:55 },
      2: { fontStyle:'bold', textColor:gray, cellWidth:40 },
      3: { textColor:navy, fontStyle:'bold' },
    },
    margin: { left:14, right:14 },
  });
  y = doc.lastAutoTable.finalY + 4;

  // -- Tabla de cotizacion por conceptos --
  const bonCC = r.familiaNumerosa ? '-45%' : '-20%';
  const bon62 = r.mayor62 ? ' +75%' : '';

  doc.autoTable({
    startY: y,
    head: [['Concepto', '% Empleador', 'EUR Empleador', '% Trabajadora', 'EUR Trabajadora']],
    body: [
      ['CC ' + bonCC + bon62, fmtPct(r.ccEmplTipo), fmt(r.ccEmpl), fmtPct(TIPOS[r.tipoContrato].trab.cc), fmt(r.ccTrab)],
      ['Contingencias profesionales', fmtPct(r.cpEmplTipo), fmt(r.cpEmpl), '-', '-'],
      ['Desempleo -80%', fmtPct(r.desempleoEmplNeto), fmt(r.desEmpl), fmtPct(TIPOS[r.tipoContrato].trab.desempleo), fmt(r.desTrab)],
      ['MEI', fmtPct(r.meiEmplTipo), fmt(r.meiEmpl), fmtPct(TIPOS[r.tipoContrato].trab.mei), fmt(r.meiTrab)],
      ['FOGASA -80%', fmtPct(r.fogasaEmplNeto), fmt(r.fogasaEmpl), '-', '-'],
    ],
    foot: [
      ['TOTAL CUOTA SS', '', fmt(r.cuotaEmpl), '', fmt(r.cuotaTrab)],
      ['CUOTA TOTAL (empl. + trab.)', '', '', '', fmt(r.cuotaTotal)],
    ],
    theme: 'grid',
    headStyles: { fillColor:navy, textColor:white, fontStyle:'bold', fontSize:9, font:F },
    footStyles: { fillColor:[0,43,87], textColor:white, fontStyle:'bold', font:F },
    styles: { fontSize:9, cellPadding:3, font:F },
    columnStyles: { 0:{cellWidth:78}, 1:{halign:'right',cellWidth:24}, 2:{halign:'right',cellWidth:26}, 3:{halign:'right',cellWidth:24}, 4:{halign:'right',cellWidth:26} },
    margin: { left:14, right:14 },
  });
  y = doc.lastAutoTable.finalY + 5;

  // -- Tabla de proyeccion anual --
  doc.autoTable({
    startY: y,
    body: [
      ['Coste mensual total empleador', fmt(r.costeMensualEmpl)],
      ['Salarios anuales (incl. pagas extra)', fmt(r.salariosAnuales)],
      ['Cuotas SS empleador × 12', fmt(r.cuotasAnuales)],
      ['COSTE ANUAL TOTAL EMPLEADOR', fmt(r.costeAnual)],
    ],
    theme: 'plain',
    styles: { fontSize:10, cellPadding:3, font:F },
    columnStyles: { 0:{cellWidth:120, textColor:gray}, 1:{halign:'right', fontStyle:'bold', textColor:navy} },
    didParseCell: (data) => {
      if (data.row.index === 3) { // Ultima fila: fondo dorado
        data.cell.styles.fillColor = gold;
        data.cell.styles.textColor = white;
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize  = 11;
      }
    },
    margin: { left:14, right:14 },
  });
  y = doc.lastAutoTable.finalY + 5;

  // Nota legal al pie
  doc.setFontSize(7); doc.setTextColor(...gray); doc.setFont(F, 'normal');
  doc.text('Informe orientativo. Normativa: RD 126/2026 (SMI), RDL 16/2022, tablas TGSS 2026. Verificar con la TGSS o con un Graduado Social.', 14, y, {maxWidth:182});

  // Pie de pagina del PDF
  doc.setFillColor(...navy);
  doc.rect(0, 285, 210, 12, 'F');
  doc.setTextColor(...white); doc.setFontSize(8); doc.setFont(F, 'normal');
  doc.text('graduado.social · Calculadora de costes del empleo de hogar 2026', 105, 292, {align:'center'});

  // Descarga el archivo PDF en el navegador
  doc.save(nombreFichero() + '.pdf');
}

// ============================================================
// EXPORTAR A WORD (.docx)
// Usa la librería docx.js para generar un archivo Word estructurado.
// Es una función async porque Packer.toBlob() devuelve una Promesa.
// ============================================================
async function exportDOCX() {
  if (!state.lastResult) { alert('Introduce los datos primero.'); return; }
  try { await loadScripts(['/assets/vendor/docx.iife.min.js', '/assets/vendor/FileSaver.min.js']); }
  catch (e) { alert('No se pudo cargar el generador de Word. Inténtalo de nuevo.'); return; }

  const r = state.lastResult;
  // Desestructura los constructores necesarios de la librería docx
  const { Document, Packer, Paragraph, Table, TableRow, TableCell,
          TextRun, AlignmentType, WidthType, ShadingType } = docx;

  // Colores en formato hexadecimal (sin #) que usa la librería docx
  const navyHex = '00458A', goldHex = '005DB9', whiteHex = 'FFFFFF',
        grayHex = '55565A', greenHex = '166534', redHex = 'DC2626';

  // Función auxiliar para crear celdas de tabla con opciones de estilo
  const cell = (text, opts = {}) => new TableCell({
    children: [new Paragraph({
      children: [new TextRun({ text: String(text), bold: opts.bold||false, color: opts.color||'1e293b', size: opts.size||20, italics: opts.italics||false })],
      alignment: opts.align || AlignmentType.LEFT,
    })],
    shading: opts.bg ? { type: ShadingType.CLEAR, fill: opts.bg } : undefined,
    columnSpan: opts.span, // Para combinar celdas horizontalmente
    margins: { top:80, bottom:80, left:120, right:120 },
  });

  const bonCC = r.familiaNumerosa ? '−45%' : '−20%';
  const bon62 = r.mayor62 ? ' +75%' : '';

  // Construye el documento Word con secciones, párrafos y tablas
  const doc2 = new Document({ sections: [{ properties: { page: { margin:{ top:900,bottom:900,left:1000,right:1000 } } }, children: [
    new Paragraph({ children:[new TextRun({text:'José David Lara Rosa · Graduado Social',bold:true,size:30,color:navyHex})], spacing:{after:60} }),
    new Paragraph({ children:[new TextRun({text:'Informe de Costes — Empleo de Hogar',size:24,color:navyHex})], spacing:{after:60} }),
    new Paragraph({ children:[new TextRun({text:`Fecha: ${new Date().toLocaleDateString('es-ES')}  ·  SMI 2026 · Tablas TGSS 2026`,size:18,color:grayHex})], spacing:{after:300} }),

    // ── Bloque cliente ──
    new Paragraph({ children:[new TextRun({text:'Resumen para el empleador/a',bold:true,size:26,color:navyHex})], spacing:{before:200,after:120} }),
    new Table({ width:{size:100,type:WidthType.PERCENTAGE}, rows:[
      new TableRow({ tableHeader:true, children:[
        cell('SALARIO BRUTO',{bold:true,color:whiteHex,bg:navyHex}),
        cell('',{bg:navyHex}),
        cell('SALARIO NETO APROX.',{bold:true,color:whiteHex,bg:navyHex}),
        cell('',{bg:navyHex}),
      ]}),
      new TableRow({ children:[cell('Sin pagas prorrateadas',{color:grayHex}), cell(fmt(r.brutoSin),{align:AlignmentType.RIGHT,bold:true,color:navyHex}), cell(`− Retención IRPF (${r.irpf}%)`,{color:redHex}), cell('−'+fmt(r.irpfMensual),{align:AlignmentType.RIGHT,color:redHex})] }),
      new TableRow({ children:[cell('Con pagas prorrateadas',{color:grayHex}), cell(fmt(r.brutoCon),{align:AlignmentType.RIGHT,bold:true,color:navyHex}), cell('− Cuota SS trabajadora',{color:redHex}), cell('−'+fmt(r.cuotaTrab),{align:AlignmentType.RIGHT,color:redHex})] }),
      new TableRow({ children:[cell('',{}), cell('',{}), cell('NETO sin pagas',{bold:true,color:greenHex,bg:'DCFCE7'}), cell(fmt(r.netoSin),{align:AlignmentType.RIGHT,bold:true,color:greenHex,bg:'DCFCE7',size:22})] }),
      new TableRow({ children:[cell('',{}), cell('',{}), cell('NETO con pagas',{bold:true,color:'14532D',bg:'BBF7D0'}), cell(fmt(r.netoCon),{align:AlignmentType.RIGHT,bold:true,color:'14532D',bg:'BBF7D0',size:24})] }),
    ]}),

    new Paragraph({ children:[new TextRun({text:'Seguridad Social — Cargo mensual en cuenta bancaria',bold:true,size:22,color:navyHex})], spacing:{before:240,after:100} }),
    new Table({ width:{size:100,type:WidthType.PERCENTAGE}, rows:[
      new TableRow({ children:[
        cell(`Base de cotización: ${fmt(r.base)}   ·   Tramo ${r.tramo}`,{color:whiteHex,bg:navyHex}),
        cell('CUOTA MENSUAL',{bold:true,color:goldHex,bg:navyHex,align:AlignmentType.RIGHT}),
        cell(fmt(r.cuotaTotal),{bold:true,color:goldHex,bg:navyHex,align:AlignmentType.RIGHT,size:28}),
      ]})
    ]}),

    // ── Bloque profesional ──
    new Paragraph({ children:[new TextRun({text:'Información adicional para el profesional',bold:true,size:22,color:grayHex})], spacing:{before:360,after:120} }),
    new Table({ width:{size:100,type:WidthType.PERCENTAGE}, rows:[
      new TableRow({children:[cell('Horas/mes',{bold:true,color:navyHex}),cell(fmtH(r.horasMes)+' h'),cell('Retribución total',{bold:true,color:navyHex}),cell(fmt(r.retribucionTotal))]}),
      new TableRow({children:[cell('Base cotización',{bold:true,color:navyHex}),cell(`${fmt(r.base)} (Tramo ${r.tramo})`),cell('Tipo contrato',{bold:true,color:navyHex}),cell(r.tipoContrato==='indefinido'?'Indefinido / Fijo-disc.':'Temporal')]}),
    ]}),

    new Paragraph({ children:[new TextRun({text:'Desglose de cotización',bold:true,size:20,color:navyHex})], spacing:{before:240,after:100} }),
    new Table({ width:{size:100,type:WidthType.PERCENTAGE}, rows:[
      new TableRow({tableHeader:true,children:[cell('Concepto',{bold:true,color:whiteHex,bg:navyHex}),cell('% Empl.',{bold:true,color:whiteHex,bg:navyHex,align:AlignmentType.RIGHT}),cell('€ Empl.',{bold:true,color:whiteHex,bg:navyHex,align:AlignmentType.RIGHT}),cell('% Trab.',{bold:true,color:whiteHex,bg:navyHex,align:AlignmentType.RIGHT}),cell('€ Trab.',{bold:true,color:whiteHex,bg:navyHex,align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell(`CC ${bonCC}${bon62}`),cell(fmtPct(r.ccEmplTipo),{align:AlignmentType.RIGHT}),cell(fmt(r.ccEmpl),{align:AlignmentType.RIGHT}),cell(fmtPct(TIPOS[r.tipoContrato].trab.cc),{align:AlignmentType.RIGHT}),cell(fmt(r.ccTrab),{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('Contingencias profesionales'),cell(fmtPct(r.cpEmplTipo),{align:AlignmentType.RIGHT}),cell(fmt(r.cpEmpl),{align:AlignmentType.RIGHT}),cell('—',{align:AlignmentType.RIGHT}),cell('—',{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('Desempleo −80%'),cell(fmtPct(r.desempleoEmplNeto),{align:AlignmentType.RIGHT}),cell(fmt(r.desEmpl),{align:AlignmentType.RIGHT}),cell(fmtPct(TIPOS[r.tipoContrato].trab.desempleo),{align:AlignmentType.RIGHT}),cell(fmt(r.desTrab),{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('MEI'),cell(fmtPct(r.meiEmplTipo),{align:AlignmentType.RIGHT}),cell(fmt(r.meiEmpl),{align:AlignmentType.RIGHT}),cell(fmtPct(TIPOS[r.tipoContrato].trab.mei),{align:AlignmentType.RIGHT}),cell(fmt(r.meiTrab),{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('FOGASA −80%'),cell(fmtPct(r.fogasaEmplNeto),{align:AlignmentType.RIGHT}),cell(fmt(r.fogasaEmpl),{align:AlignmentType.RIGHT}),cell('—',{align:AlignmentType.RIGHT}),cell('—',{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('TOTAL CUOTA SS',{bold:true,color:whiteHex,bg:navyHex}),cell('',{bg:navyHex}),cell(fmt(r.cuotaEmpl),{bold:true,color:whiteHex,bg:navyHex,align:AlignmentType.RIGHT}),cell('',{bg:navyHex}),cell(fmt(r.cuotaTrab),{bold:true,color:whiteHex,bg:navyHex,align:AlignmentType.RIGHT})]}),
    ]}),

    new Paragraph({ children:[new TextRun({text:'Proyección anual',bold:true,size:20,color:navyHex})], spacing:{before:240,after:100} }),
    new Table({ width:{size:100,type:WidthType.PERCENTAGE}, rows:[
      new TableRow({children:[cell('Coste mensual total empleador',{bold:true,color:navyHex}),cell(fmt(r.costeMensualEmpl),{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('Salarios anuales (incl. pagas extra)',{bold:true,color:navyHex}),cell(fmt(r.salariosAnuales),{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('Cuotas SS empleador × 12',{bold:true,color:navyHex}),cell(fmt(r.cuotasAnuales),{align:AlignmentType.RIGHT})]}),
      new TableRow({children:[cell('COSTE ANUAL TOTAL EMPLEADOR',{bold:true,color:whiteHex,bg:goldHex}),cell(fmt(r.costeAnual),{bold:true,color:whiteHex,bg:goldHex,align:AlignmentType.RIGHT,size:24})]}),
    ]}),

    new Paragraph({ children:[new TextRun({text:'Informe orientativo. Normativa: RD 126/2026 (SMI 2026), RDL 16/2022, tablas TGSS 2026.',italics:true,size:16,color:'94a3b8'})], spacing:{before:400} }),
  ] }] });

  // Genera el archivo y lo descarga con FileSaver.js
  const blob = await Packer.toBlob(doc2);
  saveAs(blob, nombreFichero() + '.docx');
}

// ============================================================
// EXPORTAR A GOOGLE DOCS
// Como Google Docs no tiene API directa, el proceso es:
//   1. Generar el informe como HTML con formato de tabla
//   2. Copiarlo al portapapeles (con formato HTML si el navegador lo soporta)
//   3. Abrir Google Docs y mostrar instrucciones para pegar
// ============================================================
async function exportGoogleDocs() {
  if (!state.lastResult) { alert('Introduce los datos primero.'); return; }
  const r = state.lastResult;
  const bonCC = r.familiaNumerosa ? '−45%' : '−20%';
  const bon62 = r.mayor62 ? ' +75%' : '';

  // Construye el HTML del informe usando template literals (backtick strings)
  const html = `
<h1 style="color:#00458a">Informe de costes · Empleo de hogar</h1><p style="color:#55565a">José David Lara Rosa · Graduado Social · Colegiado n.º 1351 · graduado.social</p>
<p style="color:#64748b">Fecha: ${new Date().toLocaleDateString('es-ES')} · SMI 2026 · Tablas TGSS 2026</p>
<hr>
<h2 style="color:#00458a">Resumen para el empleador/a</h2>
<table border="1" cellpadding="8" style="border-collapse:collapse; width:100%">
<tr style="background:#00458a; color:white"><th colspan="2">SALARIO BRUTO</th><th colspan="2">SALARIO NETO APROX. (EN MANO)</th></tr>
<tr><td>Sin pagas prorrateadas</td><td><b>${fmt(r.brutoSin)}</b></td><td style="color:#dc2626">− Retención IRPF (${r.irpf}%)</td><td style="color:#dc2626">−${fmt(r.irpfMensual)}</td></tr>
<tr><td>Con pagas prorrateadas</td><td><b>${fmt(r.brutoCon)}</b></td><td style="color:#dc2626">− Cuota SS trabajadora</td><td style="color:#dc2626">−${fmt(r.cuotaTrab)}</td></tr>
<tr><td></td><td></td><td style="background:#dcfce7; color:#166534"><b>NETO sin pagas</b></td><td style="background:#dcfce7; color:#166534; font-size:14px"><b>${fmt(r.netoSin)}</b></td></tr>
<tr><td></td><td></td><td style="background:#bbf7d0; color:#14532d"><b>NETO con pagas</b></td><td style="background:#bbf7d0; color:#14532d; font-size:16px"><b>${fmt(r.netoCon)}</b></td></tr>
</table>
<br>
<table border="1" cellpadding="8" style="border-collapse:collapse; width:100%; background:#00458a; color:white">
<tr><td><b>Seguridad Social — Cargo en cuenta bancaria</b><br>Base: ${fmt(r.base)} · Tramo ${r.tramo}</td><td style="text-align:center"><b>CUOTA MENSUAL:</b><br><span style="font-size:20px; color:#9cc3ee">${fmt(r.cuotaTotal)}</span></td></tr>
</table>
<br><hr>
<h2 style="color:#64748b; font-size:14px">Información adicional para el profesional</h2>
<table border="1" cellpadding="6" style="border-collapse:collapse; width:100%">
<tr style="background:#00458a; color:white"><th>Concepto</th><th>% Empleador</th><th>€ Empleador</th><th>% Trabajadora</th><th>€ Trabajadora</th></tr>
<tr><td>CC ${bonCC}${bon62}</td><td>${fmtPct(r.ccEmplTipo)}</td><td>${fmt(r.ccEmpl)}</td><td>${fmtPct(TIPOS[r.tipoContrato].trab.cc)}</td><td>${fmt(r.ccTrab)}</td></tr>
<tr><td>Contingencias profesionales</td><td>${fmtPct(r.cpEmplTipo)}</td><td>${fmt(r.cpEmpl)}</td><td>—</td><td>—</td></tr>
<tr><td>Desempleo −80%</td><td>${fmtPct(r.desempleoEmplNeto)}</td><td>${fmt(r.desEmpl)}</td><td>${fmtPct(TIPOS[r.tipoContrato].trab.desempleo)}</td><td>${fmt(r.desTrab)}</td></tr>
<tr><td>MEI</td><td>${fmtPct(r.meiEmplTipo)}</td><td>${fmt(r.meiEmpl)}</td><td>${fmtPct(TIPOS[r.tipoContrato].trab.mei)}</td><td>${fmt(r.meiTrab)}</td></tr>
<tr><td>FOGASA −80%</td><td>${fmtPct(r.fogasaEmplNeto)}</td><td>${fmt(r.fogasaEmpl)}</td><td>—</td><td>—</td></tr>
<tr style="background:#00458a; color:white"><td><b>TOTAL CUOTA SS</b></td><td></td><td><b>${fmt(r.cuotaEmpl)}</b></td><td></td><td><b>${fmt(r.cuotaTrab)}</b></td></tr>
</table>
<br>
<table border="1" cellpadding="6" style="border-collapse:collapse; width:100%">
<tr><td>Coste mensual total empleador</td><td><b>${fmt(r.costeMensualEmpl)}</b></td></tr>
<tr><td>Salarios anuales (incl. pagas extra)</td><td><b>${fmt(r.salariosAnuales)}</b></td></tr>
<tr><td>Cuotas SS empleador × 12</td><td><b>${fmt(r.cuotasAnuales)}</b></td></tr>
<tr style="background:#005db9; color:white"><td><b>COSTE ANUAL TOTAL EMPLEADOR</b></td><td><b>${fmt(r.costeAnual)}</b></td></tr>
</table>
<p style="color:#94a3b8; font-size:11px; margin-top:16px"><i>Informe orientativo. Normativa: RD 126/2026 (SMI), RDL 16/2022, tablas TGSS 2026.</i></p>`;

  let copiado = false;
  try {
    // Intenta copiar con formato HTML (mantiene tablas y estilos al pegar)
    const blob = new Blob([html], { type:'text/html' });
    await navigator.clipboard.write([new ClipboardItem({'text/html': blob})]);
    copiado = true;
  } catch {
    // Fallback: copia como texto plano si el navegador no soporta HTML en portapapeles
    try { await navigator.clipboard.writeText(html.replace(/<[^>]+>/g, '')); copiado = true; } catch {}
  }

  // Abre Google Docs en una nueva pestaña y muestra instrucciones al usuario
  window.open('https://docs.google.com/document/create', '_blank');
  showModal('📋 Contenido listo para Google Docs',
    `Se ha abierto Google Docs en una nueva pestaña.${copiado ? ' El informe está en el portapapeles.' : ''}<br><br>
    <strong>Pega con <span class="kbd">Ctrl + Shift + V</span></strong> para mantener el formato de tabla.<br><br>
    💡 Alternativa: usa <strong>Exportar Word (.docx)</strong> e impórtalo desde Google Drive.`);
}

// ============================================================
// INICIALIZACIÓN
// Se ejecuta cuando el HTML está completamente cargado (DOMContentLoaded).
// ============================================================
// Acciones de los botones. El HTML solo indica cuál toca (data-accion, data-valor):
// la política de seguridad de la página (CSP) no permite código dentro del HTML.
const ACCIONES = { setEntradaMode, setHoraMode, setPago, toggleCheck, copiarResumen,
                   exportPDF, exportDOCX, exportGoogleDocs, closeModal };

window.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-accion]').forEach(el =>
    el.addEventListener('click', () => ACCIONES[el.dataset.accion](el.dataset.valor)));
  document.querySelectorAll('[data-recalcular]').forEach(el =>
    el.addEventListener(el.dataset.recalcular, () => recalcular()));

  // Inicializa el formulario: primero el modo de horas (actualiza el hint), luego salario mensual
  setHoraMode('semana');
  setPago('monthly');

  // Listener especial para el campo de horas: actualiza el salario mínimo
  // sugerido en tiempo real cuando se cambia la jornada en modo mensual
  $('horas').addEventListener('input', () => {
    if (state.pagoMode === 'monthly') {
      const h = parseFloat($('horas').value)||0;
      const hm = state.horaMode === 'semana' ? h*4 : h;
      const p = Math.min(hm/HORAS_JORNADA_COMPLETA_MES,1);
      const s = (Math.ceil(SMI_MENSUAL*p * 100) / 100).toFixed(2);
      // Actualiza automáticamente salario y pagas para que no quede por debajo del SMI
      $('salarioMensual').value = s;
      $('pagasAnuales').value   = (parseFloat(s)*2).toFixed(2);
    }
    // Actualiza el texto de ayuda de horas con la equivalencia en la otra unidad
    const h = parseFloat($('horas').value)||0;
    const hm = state.horaMode==='semana' ? h*4 : h;
    const hs = state.horaMode==='semana' ? h : h/4;
    $('horasHint').textContent = state.horaMode==='semana'
      ? `≈ ${fmtH(hm)} horas/mes · Jornada completa = 40 h/sem · 160 h/mes`
      : `≈ ${fmtH(hs)} horas/semana · Jornada completa = 160 h/mes`;
    // Recalcular DESPUÉS de actualizar salario y pagas (evita condición de carrera)
    recalcular();
  });

  // Listener para el salario mensual: actualiza las pagas extra automáticamente
  $('salarioMensual').addEventListener('input', () => {
    const s = parseFloat($('salarioMensual').value)||0;
    $('pagasAnuales').value = (s*2).toFixed(2); // Por convenio: 2 pagas = 2 × salario mensual
    recalcular();
  });
});
