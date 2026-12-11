# Auditoría: separación de datos entre cuentas

- **Fecha:** 2026-12-11
- **Proyecto:** money_manager_app (React + localStorage, `mm_*`)
- **Alcance:** verificación estática del código fuente (sin ejecución de tests/runtime)
- **Solicitud:** "verifica que los datos entre cuentas esten separados" + "documenta todo"

## 1. Resumen ejecutivo

La app implementa un modelo con **cuentas** (`accounts`) que agrupan **billeteras** (`wallets`) mediante `wallet.accountId`. La selección activa se guarda en `selectedAccountId`. Las transacciones se asocian por `walletId` (no por `accountId`), por lo que la separación efectiva depende de que cada billetera pertenezca a la cuenta correcta y de que las vistas filtren por las billeteras de la cuenta activa.

**Resultado:** la separación está **parcialmente implementada**. El flujo principal (billeteras, transacciones, calendario, estadísticas, modal) filtra por cuenta. Se detectaron huecos que pueden causar mezcla, datos huérfanos/invisibles o pérdida de contexto al restaurar backups.

| Área | Estado | Nota |
|---|---|---|
| Billeteras (listado/saldo) | ✅ Separado | Filtra por `selectedAccountId`. |
| Transacciones (listado) | ⚠️ Parcial | Filtra por wallets de la cuenta; **si la cuenta no tiene wallets, muestra todas** (fuga). |
| Calendario / Estadísticas | ✅ Separado | Filtran por `walletId` perteneciente a la cuenta; con 0 wallets muestran vacío. |
| Modal de transacción | ✅ Separado | Solo ofrece wallets/categorías de la cuenta activa. |
| Categorías | ⚠️ Parcial | Filtra estricto por `accountId`; **crear categoría nueva no asigna `accountId`** (queda huérfana/invisible). |
| Presupuestos / Metas / Deudas | ✅ Separado (alta) | Se crean con `accountId` y se listan por cuenta. Filtro estricto (ver §4.2). |
| Recurrentes | ⚠️ Parcial | Se crea con `accountId`, pero el `walletId` por defecto es global (`wallets[0]`) y el form no permite elegir wallet/categoría. |
| Cuentas (eliminación) | ⚠️ Parcial | Bloquea si hay wallets asociadas; **no valida/limpia** categorías/presupuestos/metas/deudas/recurrentes/transacciones huérfanas. |
| Exportar/Importar | ❌ No preserva cuentas | Omite `accounts`, `currencies` y `selectedAccountId`. |
| Totales multi-moneda | ⚠️ Caveat | Suman montos sin conversión de moneda (mezcla numérica dentro de la misma cuenta, no entre cuentas). |

## 2. Modelo de datos (evidencia)

Fuente: `src/context/AppContext.jsx`.

- **Cuenta:** `{ id, name, icon }`. Por defecto `a1 Personal` (líneas 7-9).
- **Billetera:** `{ id, name, balance, currency, icon, accountId }` (líneas 11-14). La propiedad de cuenta es `accountId`.
- **Categoría:** incluye `accountId` en defaults (líneas 16-23). Subcategorías no tienen `accountId` propio; heredan el alcance vía la categoría padre.
- **Transacción:** guarda `walletId` (y `fromWalletId`/`toWalletId` en transferencias); **no guarda `accountId`** (líneas 76-134). La cuenta se infiere por la billetera.
- **Presupuesto/Meta/Deuda/Recurrente:** se crean con `accountId: selectedAccountId` en sus admins (ver §3).
- **Estado activo:** `selectedAccountId`, persistido en `mm_selectedAccountId` (líneas 49, 74).
- **Persistencia:** cada colección se guarda en localStorage con prefijo `mm_` (líneas 53-74; `src/services/storage.js`).

## 3. Mecanismos de separación (por área)

### 3.1 Billeteras (separado)
- Vista: `currentWallets = wallets.filter(w => w.accountId === selectedAccountId)` y total por moneda sobre el mismo filtro. `src/components/views/WalletView.jsx:10-24`.
- Admin: al crear asigna `accountId: selectedAccountId`; lista con fallback `(w.accountId || accounts[0]?.id) === selectedAccountId`. `src/components/admin/WalletsAdmin.jsx:15,25,40`.

### 3.2 Transacciones (parcial)
- Listado: calcula `accountWalletIds = wallets.filter(w => w.accountId === selectedAccountId).map(w => w.id)` y filtra `if (accountWalletIds.length && !accountWalletIds.includes(t.walletId)) return false;`. `src/components/views/TransactionsView.jsx:59-63`.
- Búsqueda/resumen usan wallets/categorías del contexto; el resumen toma moneda de una wallet de la cuenta seleccionada. `src/components/views/TransactionsView.jsx:72-89`.
- **Riesgo:** el guard `accountWalletIds.length && ...` hace que, si la cuenta activa no tiene wallets, **no se aplique el filtro de cuenta** y se muestren transacciones de otras cuentas. (Inconsistente con estadísticas/calendario).

### 3.3 Calendario y estadísticas (separado)
- Ambos derivan `accountWalletIds` por `selectedAccountId` y filtran con `accountWalletIds.includes(t.walletId)` (sin el guard de longitud). `src/components/views/CalendarView.jsx:17-20`, `src/components/views/StatisticsView.jsx:13-15`.
- Con 0 wallets en la cuenta, el resultado es vacío (no hay fuga, pero sí inconsistencia de comportamiento respecto a Transacciones).

### 3.4 Modal de transacción (separado)
- `accountWallets = wallets.filter(w => w.accountId === selectedAccountId)`. `src/components/modals/TransactionModal.jsx:65`.
- Categorías filtradas por `c.accountId === selectedAccountId` y tipo. `src/components/modals/TransactionModal.jsx:66`.
- Los selectores de wallet origen/destino solo muestran `accountWallets`. `src/components/modals/TransactionModal.jsx:330-374`.
- La transacción guardada referencia `walletId/fromWalletId/toWalletId` (líneas 114-125); la pertenencia a cuenta queda implícita por la wallet.

### 3.5 Categorías (parcial / bug)
- Listado: `filtered = categories.filter(c => c.accountId === selectedAccountId)` (filtro estricto). `src/components/admin/CategoriesAdmin.jsx:47`.
- **Bug:** al crear categoría nueva se guarda `{ ...formData, type: tab, id: generateId(), subcategories: [] }` **sin `accountId`**. `src/components/admin/CategoriesAdmin.jsx:63-67`.
  - Efecto: la categoría creada queda con `accountId === undefined`, no pasa el filtro estricto y **no aparece en ninguna cuenta** (dato huérfano/invisible). Además rompe la separación lógica por cuenta.
- Al editar se preserva el objeto original (`{ ...c, ...formData }`), por lo que categorías existentes conservan su `accountId`.
- Subcategorías se guardan dentro de la categoría padre (heredan alcance por anidación); no tienen `accountId` propio.

### 3.6 Presupuestos, metas y deudas (separado en alta)
- Creación incluye `accountId: selectedAccountId`; listado filtra por `accountId === selectedAccountId`.
  - Presupuestos: `src/components/admin/BudgetsAdmin.jsx:14,25-28`.
  - Metas: `src/components/admin/GoalsAdmin.jsx:15,24-28`.
  - Deudas: `src/components/admin/DebtsAdmin.jsx:15,24-28`.
- Selección de categoría en presupuestos se limita a categorías de gasto de la cuenta activa. `src/components/admin/BudgetsAdmin.jsx:79`.

### 3.7 Recurrentes (parcial)
- Creación incluye `accountId: selectedAccountId` y listado filtra por cuenta. `src/components/admin/RecurringAdmin.jsx:15,22-27`.
- **Riesgos:**
  - Estado inicial/default usa `walletId: wallets[0]?.id` (primera wallet global, no de la cuenta). `src/components/admin/RecurringAdmin.jsx:13,19`.
  - El formulario solo edita descripción/monto/frecuencia; **no expone selector de wallet ni de categoría** (líneas 61-85), por lo que el `walletId` global puede persistirse.
  - Efecto: una regla recurrente de la cuenta A puede quedar apuntando a una wallet de la cuenta B.

### 3.8 Cuentas (parcial)
- Se puede eliminar una cuenta solo si no tiene wallets asociadas (con fallback a primera cuenta). `src/components/admin/AccountsAdmin.jsx:33-38`.
- **No** verifica ni limpia categorías/presupuestos/metas/deudas/recurrentes/transacciones asociadas a esa cuenta. Pueden quedar datos huérfanos.

## 4. Hallazgos y riesgos

### 4.1 Alta — Categoría nueva sin `accountId` (dato huérfano / ruptura de separación)
- **Evidencia:** `src/components/admin/CategoriesAdmin.jsx:63-67`.
- **Impacto:** la categoría creada no aparece en la UI (filtro estricto) y no queda asociada a ninguna cuenta. Confunde al usuario y deja basura en storage.
- **Recomendación:** incluir `accountId: selectedAccountId` al crear.

### 4.2 Alta — Export/Import no incluye cuentas (pérdida de contexto)
- **Evidencia:** `src/services/storage.js:16-53` (exporta/importa transactions, wallets, categories, settings, budgets, goals, debts, recurring; omite `accounts`, `currencies`, `selectedAccountId`).
- **Impacto:** al restaurar en otro dispositivo/estado, se pierden cuentas/monedas/selección; pueden aparecer wallets con `accountId` que ya no existe o mezclarse el contexto.
- **Recomendación:** versionar el formato e incluir `accounts`, `currencies`, `selectedAccountId` (con migración tolerante).

### 4.3 Media — Transacciones muestra todo cuando la cuenta no tiene wallets
- **Evidencia:** `src/components/views/TransactionsView.jsx:59-63` (`accountWalletIds.length && ...`).
- **Impacto:** cuenta vacía (sin wallets) puede exponer transacciones de otras cuentas. Inconsistente con Calendario/Estadísticas que devolverían vacío.
- **Recomendación:** filtrar siempre por pertenencia al conjunto de wallets de la cuenta (o mostrar vacío cuando no hay wallets).

### 4.4 Media — Recurrente toma wallet global por defecto y no permite elegirla
- **Evidencia:** `src/components/admin/RecurringAdmin.jsx:13,19,61-85`.
- **Impacto:** regla recurrente puede apuntar a wallet de otra cuenta; además el form no permite corregir wallet/categoría.
- **Recomendación:** default = primera wallet de la cuenta activa; añadir selector de wallet (filtrado por cuenta) y, si aplica, categoría.

### 4.5 Media — Filtros estrictos por `accountId` vs fallback en wallets
- **Evidencia:** wallets admin usa fallback `(w.accountId || accounts[0]?.id)` (`WalletsAdmin.jsx:40`); categorías/presupuestos/metas/deudas/recurrentes usan comparación estricta (`=== selectedAccountId`).
- **Impacto:** registros legacy/importados sin `accountId` quedan invisibles en módulos estrictos, o se comportan distinto según módulo.
- **Recomendación:** definir una estrategia única de migración (asignar `accountId` por defecto al cargar) y luego usar filtro estricto en todos lados.

### 4.6 Baja — Eliminación de cuenta no limpia datos dependientes
- **Evidencia:** `src/components/admin/AccountsAdmin.jsx:33-38`.
- **Impacto:** huérfanos en categorías/presupuestos/metas/deudas/recurrentes si alguna vez quedan sin wallets asociadas o por datos importados.
- **Recomendación:** validar dependencias o hacer cascada/migración explícita.

### 4.7 Baja (caveat) — Totales sin conversión de moneda
- **Evidencia:** `src/components/views/TransactionsView.jsx:80-89`, `src/components/views/StatisticsView.jsx:18-27`.
- **Impacto:** mezcla numérica dentro de una cuenta con wallets en distintas monedas (no es fuga entre cuentas, pero el total es engañoso).
- **Recomendación:** agrupar totales por moneda o convertir con tasa definida.

## 5. Recomendaciones (parche mínimo sugerido)

1. **CategoriesAdmin:** al crear, añadir `accountId: selectedAccountId` (y considerar migración para categorías existentes sin `accountId`).
2. **StorageService export/import:** incluir `accounts`, `currencies`, `selectedAccountId`; añadir `version`/migración.
3. **TransactionsView:** eliminar el guard `accountWalletIds.length &&` o tratar cuenta sin wallets como "sin resultados" para mantener aislamiento.
4. **RecurringAdmin:** default wallet = wallet de la cuenta activa; añadir selector de wallet filtrado por `selectedAccountId` (y categoría opcional).
5. **Migración de datos en carga (AppContext):** normalizar registros sin `accountId` (asignar cuenta por defecto) para unificar comportamiento.

## 6. Limitaciones

- Revisión **estática** del código; no se ejecutó la app ni pruebas automatizadas.
- No se verificó el comportamiento real de `localStorage` con datos legacy/importados.
- No se auditó `service-worker.js` más allá de su presencia (no afecta el modelo de datos).
- El proyecto no tiene suite de tests configurada en el repo (solo `react-scripts test` en package.json).


## 7. Correcciones aplicadas (2026-12-11)

Se aplicaron los siguientes cambios para cerrar los huecos:

1. **Categorías nuevas asignan cuenta activa** — `CategoriesAdmin` ahora guarda `accountId: selectedAccountId` al crear.
   - `src/components/admin/CategoriesAdmin.jsx`
2. **Filtro de transacciones siempre por cuenta** — se eliminó el guard `accountWalletIds.length && ...`; una cuenta sin billeteras muestra lista vacía (no fuga).
   - `src/components/views/TransactionsView.jsx`
3. **Recurrentes aisladas por cuenta** — default de billetera = primera billetera de la cuenta activa; se agregó selector de tipo/billetera/categoría filtrados por cuenta; validación de pertenencia de billetera.
   - `src/components/admin/RecurringAdmin.jsx`
4. **Export/Import preserva contexto de cuentas** — se incluyen `accounts`, `currencies`, `selectedAccountId`; versión de backup `1.1`.
   - `src/services/storage.js`
5. **Normalización/migración en carga** — se asigna `accountId` fallback a wallets/categorías/presupuestos/metas/deudas/recurrentes sin `accountId`; `selectedAccountId` se valida contra cuentas existentes y se reajusta si la cuenta desaparece.
   - `src/context/AppContext.jsx`
6. **Protección al eliminar cuenta** — se bloquea la eliminación si existen categorías/presupuestos/metas/deudas/recurrentes asociados.
   - `src/components/admin/AccountsAdmin.jsx`

**Validación:** no se pudo ejecutar `npm run build`/tests en este entorno (no hay `node`/`npm` en PATH). Se verificó por revisión estática y por inspección de los diffs aplicados.
