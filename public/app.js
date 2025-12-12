const API_URL = 'http://localhost:3000/api';

// Estado global
let clientes = [];
let productos = [];
let facturas = [];
let clientesPaginaActual = 1;
let clienteBusqueda = '';
const CLIENTES_POR_PAGINA = 10;
let configuracion = {};
let facturasFiltro = 'todas';

// Utilidad general para símbolos de moneda
const getCurrencySymbol = (currency) => {
    const symbols = { 'EUR': '€', 'USD': '$', 'MAD': 'MAD ' };
    return symbols[currency] || '€';
};

// Mensajes globales reutilizables
function showSuccess(message) {
    const box = document.getElementById('global-message');
    if (!box) return;
    box.textContent = message;
    box.className = 'global-message success';
    box.classList.remove('hidden');
    setTimeout(() => clearMessage(), 4000);
}

function showError(message) {
    const box = document.getElementById('global-message');
    if (!box) return;
    box.textContent = message;
    box.className = 'global-message error';
    box.classList.remove('hidden');
    setTimeout(() => clearMessage(), 5000);
}

function clearMessage() {
    const box = document.getElementById('global-message');
    if (!box) return;
    box.textContent = '';
    box.className = 'global-message hidden';
}

// Inicialización
document.addEventListener('DOMContentLoaded', async () => {
    initTabs();
    initClientesUI();
    setupForms();
    setupFacturaForm();
    setupConfiguracionForm();
    
    await loadConfiguracion();
    await loadData();
    
    // Establecer fecha actual por defecto con moneda/IVA de configuración
    document.getElementById('factura-fecha').valueAsDate = new Date();
    aplicarConfiguracionFactura();
});

// Sistema de pestañas
function initTabs() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');
    
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.dataset.tab;
            
            // Remover active de todos
            tabButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));
            
            // Agregar active al seleccionado
            btn.classList.add('active');
            document.getElementById(targetTab).classList.add('active');
            
            // Recargar datos si es necesario
            if (targetTab === 'facturas' || targetTab === 'nueva-factura') {
                loadData();
            }
            if (targetTab === 'dashboard') {
                loadStats();
            }
            if (targetTab === 'configuracion') {
                loadConfiguracion();
            }
        });
    });
}

function initClientesUI() {
    const searchInput = document.getElementById('cliente-search');
    const btnPrev = document.getElementById('clientes-prev');
    const btnNext = document.getElementById('clientes-next');
    
    if (searchInput) {
        // Búsqueda en frontend sobre el array ya cargado
        searchInput.addEventListener('input', (e) => {
            clienteBusqueda = e.target.value;
            clientesPaginaActual = 1;
            renderClientes();
        });
    }
    
    // Controles de paginación
    if (btnPrev && btnNext) {
        btnPrev.addEventListener('click', () => {
            if (clientesPaginaActual > 1) {
                clientesPaginaActual--;
                renderClientes();
            }
        });
        
        btnNext.addEventListener('click', () => {
            const totalPaginas = calcularPaginasClientes();
            if (clientesPaginaActual < totalPaginas) {
                clientesPaginaActual++;
                renderClientes();
            }
        });
    }
}

// Cargar datos
async function loadData() {
    await Promise.all([
        loadClientes(),
        loadProductos(),
        loadFacturas()
    ]);
    
    // Actualizar selectores en nueva factura
    updateFacturaSelectors();
}

async function loadConfiguracion() {
    try {
        const response = await fetch(`${API_URL}/configuracion`);
        configuracion = await response.json();
        rellenarFormularioConfiguracion();
        aplicarConfiguracionFactura();
    } catch (error) {
        console.error('Error cargando configuración:', error);
        showError('No se pudo cargar la configuración');
    }
}

function aplicarConfiguracionFactura() {
    // Aplica moneda/IVA por defecto si existen
    const monedaSelect = document.getElementById('factura-moneda');
    if (monedaSelect && configuracion?.moneda_defecto) {
        monedaSelect.value = configuracion.moneda_defecto;
    }
}

async function loadClientes() {
    try {
        const response = await fetch(`${API_URL}/clientes`);
        clientes = await response.json();
        clientesPaginaActual = 1;
        renderClientes();
    } catch (error) {
        console.error('Error cargando clientes:', error);
        showClientesMessage('error', 'No se pudieron cargar los clientes');
    }
}

async function loadProductos() {
    try {
        const response = await fetch(`${API_URL}/productos`);
        productos = await response.json();
        renderProductos();
    } catch (error) {
        console.error('Error cargando productos:', error);
    }
}

async function loadFacturas() {
    try {
        const response = await fetch(`${API_URL}/facturas`);
        facturas = await response.json();
        renderFacturas();
    } catch (error) {
        console.error('Error cargando facturas:', error);
    }
}

// Renderizar listas
function renderClientes() {
    const tbody = document.getElementById('clientes-table-body');
    const emptyState = document.getElementById('clientes-empty');
    const pagination = document.getElementById('clientes-pagination');
    const pageLabel = document.getElementById('clientes-page-label');
    const prevBtn = document.getElementById('clientes-prev');
    const nextBtn = document.getElementById('clientes-next');
    if (!tbody) return;
    
    // Búsqueda frontend por nombre, email o NIF
    const term = clienteBusqueda.trim().toLowerCase();
    const clientesFiltrados = clientes.filter((c) => {
        const nombre = (c.nombre || '').toLowerCase();
        const email = (c.email || '').toLowerCase();
        const nif = (c.nif || '').toLowerCase();
        return (
            term === '' ||
            nombre.includes(term) ||
            email.includes(term) ||
            nif.includes(term)
        );
    });
    
    const totalPaginas = calcularPaginasClientes(clientesFiltrados.length);
    if (clientesPaginaActual > totalPaginas) {
        clientesPaginaActual = totalPaginas || 1;
    }
    
    // Segmento paginado (10 clientes por página)
    const inicio = (clientesPaginaActual - 1) * CLIENTES_POR_PAGINA;
    const paginados = clientesFiltrados.slice(inicio, inicio + CLIENTES_POR_PAGINA);
    
    if (clientesFiltrados.length === 0) {
        tbody.innerHTML = '';
        if (emptyState) emptyState.style.display = 'block';
        if (pagination) pagination.style.display = 'none';
        return;
    } else {
        if (emptyState) emptyState.style.display = 'none';
    }
    
    tbody.innerHTML = paginados.map(cliente => `
        <tr>
            <td>${cliente.nombre || '-'}</td>
            <td>${cliente.email || '-'}</td>
            <td>${cliente.telefono || '-'}</td>
            <td>${cliente.nif || '-'}</td>
            <td>
                <div class="item-actions">
                    <button class="btn-view" onclick="verCliente(${cliente.id})">Ver</button>
                    <button class="btn-delete" onclick="deleteCliente(${cliente.id})">Eliminar</button>
                </div>
            </td>
        </tr>
    `).join('');
    
    // Controles de paginación
    if (pagination && pageLabel) {
        if (clientesFiltrados.length > CLIENTES_POR_PAGINA) {
            pagination.style.display = 'flex';
            pageLabel.textContent = `Página ${clientesPaginaActual} de ${totalPaginas}`;
            if (prevBtn && nextBtn) {
                prevBtn.disabled = clientesPaginaActual === 1;
                nextBtn.disabled = clientesPaginaActual === totalPaginas;
            }
        } else {
            pagination.style.display = 'none';
        }
    }
}

function calcularPaginasClientes(total = clientes.length) {
    return Math.max(1, Math.ceil(total / CLIENTES_POR_PAGINA));
}

function verCliente(id) {
    const cliente = clientes.find(c => c.id === id);
    // Handler placeholder para vista futura
    console.log('Ver cliente (placeholder):', cliente || id);
}

function showClientesMessage(type, message) {
    const messageBox = document.getElementById('clientes-message');
    if (!messageBox) return;
    messageBox.textContent = message;
    messageBox.className = `inline-message ${type}`;
    messageBox.style.display = 'block';
    setTimeout(() => {
        hideClientesMessage();
    }, 3500);
}

function hideClientesMessage() {
    const messageBox = document.getElementById('clientes-message');
    if (messageBox) {
        messageBox.style.display = 'none';
    }
}

function renderProductos() {
    const container = document.getElementById('lista-productos');
    if (productos.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #999; padding: 20px;">No hay productos registrados</p>';
        return;
    }
    
    container.innerHTML = productos.map(producto => `
        <div class="item-card">
            <div class="item-info">
                <h4>${producto.nombre}</h4>
                ${producto.descripcion ? `<p>${producto.descripcion}</p>` : ''}
                <p><strong>Precio:</strong> €${parseFloat(producto.precio).toFixed(2)}</p>
                <p><strong>IVA:</strong> ${producto.iva}%</p>
            </div>
            <div class="item-actions">
                <button class="btn-delete" onclick="deleteProducto(${producto.id})">Eliminar</button>
            </div>
        </div>
    `).join('');
}

function renderFacturas() {
    const container = document.getElementById('lista-facturas');
    if (facturas.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #999; padding: 20px;">No hay facturas creadas</p>';
        return;
    }
    
    const facturasFiltradas = facturasFiltro === 'pendiente'
        ? facturas.filter(f => (f.estado || '').toUpperCase() === 'PENDIENTE')
        : facturas;
    
    const rows = facturasFiltradas.map((factura) => {
        const currencySymbol = getCurrencySymbol(factura.currency || 'EUR');
        const estado = factura.estado || 'pendiente';
        const estadoUpper = estado.toUpperCase();
        return `
            <tr>
                <td>${factura.numero}</td>
                <td>${factura.cliente_nombre || '-'}</td>
                <td>${new Date(factura.fecha).toLocaleDateString('es-ES')}</td>
                <td>${currencySymbol}${parseFloat(factura.total).toFixed(2)}</td>
                <td><span class="estado-pill ${estado.toLowerCase()}">${estadoUpper}</span></td>
                <td>
                    <div class="factura-actions">
                        <button class="btn-pdf" onclick="downloadPDF(${factura.id})">PDF</button>
                        <button class="btn-email" onclick="sendInvoiceEmail(${factura.id})">Email</button>
                        <button class="btn-whatsapp" onclick="sendWhatsapp(${factura.id})">WhatsApp</button>
                        ${estadoUpper === 'PENDIENTE' ? `<button class="btn-secondary" onclick="markFacturaPagada(${factura.id})">Marcar como pagada</button>` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
    
    container.innerHTML = `
        <div class="facturas-filter">
            <label for="facturas-filter">Filtrar:</label>
            <select id="facturas-filter">
                <option value="todas">Todas</option>
                <option value="pendiente">Solo pendientes</option>
            </select>
        </div>
        <div class="table-wrapper">
            <table class="rimtech-table">
                <thead>
                    <tr>
                        <th>Número</th>
                        <th>Cliente</th>
                        <th>Fecha</th>
                        <th>Total</th>
                        <th>Estado</th>
                        <th>Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                </tbody>
            </table>
        </div>
    `;

    // Configurar select de filtro
    const selectFiltro = document.getElementById('facturas-filter');
    if (selectFiltro) {
        selectFiltro.value = facturasFiltro;
        selectFiltro.onchange = (e) => {
            facturasFiltro = e.target.value;
            renderFacturas();
        };
    }
}

// Formularios
function setupForms() {
    // Formulario de cliente
    const formCliente = document.getElementById('form-cliente');
    if (!formCliente) {
        console.error('Error: No se encontró el formulario de cliente');
        return;
    }
    
    formCliente.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const nombreInput = document.getElementById('cliente-nombre');
        if (!nombreInput || !nombreInput.value.trim()) {
            showClientesMessage('error', 'El nombre es obligatorio');
            return;
        }
        
        const cliente = {
            nombre: nombreInput.value.trim(),
            email: document.getElementById('cliente-email')?.value || '',
            telefono: document.getElementById('cliente-telefono')?.value || '',
            direccion: document.getElementById('cliente-direccion')?.value || '',
            nif: document.getElementById('cliente-nif')?.value || ''
        };
        
        console.log('Enviando cliente:', cliente);
        
        try {
            const response = await fetch(`${API_URL}/clientes`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(cliente)
            });
            
            console.log('Respuesta del servidor:', response.status, response.statusText);
            
            const result = await response.json();
            console.log('Resultado:', result);
            
            if (response.ok) {
                e.target.reset();
                loadClientes();
                showClientesMessage('success', 'Cliente agregado exitosamente');
                showSuccess('Cliente agregado exitosamente');
            } else {
                console.error('Error del servidor:', result);
                showClientesMessage('error', `Error al agregar cliente: ${result.error || 'Error desconocido'}`);
                showError(result.error || 'Error al agregar cliente');
            }
        } catch (error) {
            console.error('Error de red:', error);
            showClientesMessage('error', `Error de conexión: ${error.message}. Verifique el servidor`);
            showError('No se pudo agregar el cliente');
        }
    });
    
    // Formulario de producto
    document.getElementById('form-producto').addEventListener('submit', async (e) => {
        e.preventDefault();
        const producto = {
            nombre: document.getElementById('producto-nombre').value,
            descripcion: document.getElementById('producto-descripcion').value,
            precio: parseFloat(document.getElementById('producto-precio').value),
            iva: parseFloat(document.getElementById('producto-iva').value) || 21
        };
        
        try {
            const response = await fetch(`${API_URL}/productos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(producto)
            });
            
            if (response.ok) {
                e.target.reset();
                document.getElementById('producto-iva').value = 21;
                loadProductos();
                showSuccess('Producto agregado exitosamente');
            }
        } catch (error) {
            console.error('Error:', error);
            showError('Error al agregar producto');
        }
    });
}

function setupConfiguracionForm() {
    const form = document.getElementById('form-configuracion');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            nombre_empresa: document.getElementById('config-nombre').value,
            nif: document.getElementById('config-nif').value,
            direccion: document.getElementById('config-direccion').value,
            moneda_defecto: document.getElementById('config-moneda').value || 'EUR',
            iva_defecto: parseFloat(document.getElementById('config-iva').value) || 21
        };
        try {
            const response = await fetch(`${API_URL}/configuracion`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (response.ok) {
                configuracion = payload;
                aplicarConfiguracionFactura();
                showSuccess('Configuración guardada');
            } else {
                showError('No se pudo guardar la configuración');
            }
        } catch (error) {
            console.error('Error guardando configuración:', error);
            showError('Error de red al guardar configuración');
        }
    });
}

function rellenarFormularioConfiguracion() {
    if (!configuracion) return;
    const nombre = document.getElementById('config-nombre');
    const nif = document.getElementById('config-nif');
    const direccion = document.getElementById('config-direccion');
    const moneda = document.getElementById('config-moneda');
    const iva = document.getElementById('config-iva');
    if (nombre) nombre.value = configuracion.nombre_empresa || '';
    if (nif) nif.value = configuracion.nif || '';
    if (direccion) direccion.value = configuracion.direccion || '';
    if (moneda) moneda.value = configuracion.moneda_defecto || 'EUR';
    if (iva) iva.value = configuracion.iva_defecto || 21;
}

// Eliminar
async function deleteCliente(id) {
    if (!confirm('¿Está seguro de eliminar este cliente?')) return;
    
    try {
        const response = await fetch(`${API_URL}/clientes/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadClientes();
            updateFacturaSelectors();
            showClientesMessage('success', 'Cliente eliminado');
            showSuccess('Cliente eliminado');
        } else {
            showClientesMessage('error', 'No se pudo eliminar el cliente');
            showError('No se pudo eliminar el cliente');
        }
    } catch (error) {
        console.error('Error:', error);
        showClientesMessage('error', 'Error al eliminar cliente');
        showError('Error al eliminar cliente');
    }
}

async function deleteProducto(id) {
    if (!confirm('¿Está seguro de eliminar este producto?')) return;
    
    try {
        const response = await fetch(`${API_URL}/productos/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadProductos();
            showSuccess('Producto eliminado');
        }
    } catch (error) {
        console.error('Error:', error);
        showError('Error al eliminar producto');
    }
}

// Formulario de factura
let facturaItems = [];

function setupFacturaForm() {
    document.getElementById('btn-agregar-item').addEventListener('click', () => {
        addFacturaItem();
    });
    
    document.getElementById('form-factura').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        // Ocultar mensajes de error anteriores
        hideFacturaError();
        
        // Validaciones del frontend
        const clienteId = document.getElementById('factura-cliente').value;
        const fecha = document.getElementById('factura-fecha').value;
        const metodoPago = document.getElementById('factura-metodo-pago').value;
        const currency = document.getElementById('factura-moneda').value;
        
        if (!clienteId || clienteId === '') {
            showFacturaError('Por favor seleccione un cliente');
            showError('Por favor seleccione un cliente');
            return;
        }
        
        if (!fecha || fecha === '') {
            showFacturaError('Por favor seleccione una fecha');
            showError('Por favor seleccione una fecha');
            return;
        }
        
        if (facturaItems.length === 0) {
            showFacturaError('Debe agregar al menos un item a la factura');
            showError('Debe agregar al menos un item a la factura');
            return;
        }
        
        // Validar que todos los items tengan datos válidos
        for (let i = 0; i < facturaItems.length; i++) {
            const item = facturaItems[i];
            if (!item.producto_id || !item.cantidad || item.cantidad <= 0) {
                showFacturaError(`El item ${i + 1} tiene datos inválidos`);
                return;
            }
            if (!item.precio || item.precio <= 0) {
                showFacturaError(`El item ${i + 1} tiene un precio inválido`);
                return;
            }
        }
        
        const factura = {
            cliente_id: parseInt(clienteId),
            fecha: fecha,
            fecha_vencimiento: document.getElementById('factura-vencimiento').value || null,
            notas: document.getElementById('factura-notas').value || '',
            metodo_pago: metodoPago,
            currency: currency,
            items: facturaItems.map(item => ({
                producto_id: parseInt(item.producto_id),
                cantidad: parseInt(item.cantidad),
                precio_unitario: parseFloat(item.precio),
                iva: parseFloat(item.iva)
            }))
        };
        
        console.log('Enviando factura:', factura);
        
        try {
            const response = await fetch(`${API_URL}/facturas`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(factura)
            });
            
            console.log('Respuesta del servidor:', response.status, response.statusText);
            
            const result = await response.json();
            console.log('Resultado:', result);
            
            if (response.ok) {
                // Mostrar mensaje de éxito
                showFacturaSuccess(`Factura ${result.numero} creada exitosamente`);
                showSuccess(`Factura ${result.numero} creada exitosamente`);
                
                // Resetear formulario
                resetFacturaForm();
                
                // Recargar listas
                loadFacturas();
                
                // Limpiar mensaje después de 3 segundos
                setTimeout(() => {
                    hideFacturaError();
                }, 3000);
            } else {
                // Mostrar error del servidor
                const errorMsg = result.error || 'Error desconocido al crear la factura';
                console.error('Error del servidor:', errorMsg);
                showFacturaError(errorMsg);
                showError(errorMsg);
            }
        } catch (error) {
            console.error('Error de red:', error);
            showFacturaError(`Error de conexión: ${error.message}. Asegúrese de que el servidor esté ejecutándose.`);
            showError('Error de red al crear la factura');
        }
    });
}

function addFacturaItem() {
    if (productos.length === 0) {
        showError('Debe agregar productos primero');
        return;
    }
    
    facturaItems.push({
        producto_id: productos[0].id,
        cantidad: 1,
        precio: productos[0].precio,
        iva: productos[0].iva || configuracion.iva_defecto || 21
    });
    
    renderFacturaItems();
    updateTotales();
}

function removeFacturaItem(index) {
    facturaItems.splice(index, 1);
    renderFacturaItems();
    updateTotales();
}

function renderFacturaItems() {
    const container = document.getElementById('factura-items');
    
    if (facturaItems.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #999; padding: 20px;">No hay items agregados</p>';
        return;
    }
    
    // Obtener símbolo de moneda seleccionada
    const currencySelect = document.getElementById('factura-moneda');
    const currency = currencySelect ? currencySelect.value : 'EUR';
    const getCurrencySymbol = (currency) => {
        const symbols = { 'EUR': '€', 'USD': '$', 'MAD': 'MAD ' };
        return symbols[currency] || '€';
    };
    const currencySymbol = getCurrencySymbol(currency);
    
    container.innerHTML = facturaItems.map((item, index) => {
        const producto = productos.find(p => p.id === item.producto_id);
        const subtotal = item.cantidad * item.precio;
        const ivaAmount = subtotal * (item.iva / 100);
        const total = subtotal + ivaAmount;
        
        return `
            <div class="factura-item">
                <select onchange="updateFacturaItem(${index}, 'producto_id', this.value)">
                    ${productos.map(p => `
                        <option value="${p.id}" ${p.id === item.producto_id ? 'selected' : ''}>
                            ${p.nombre} - ${currencySymbol}${parseFloat(p.precio).toFixed(2)}
                        </option>
                    `).join('')}
                </select>
                <input type="number" value="${item.cantidad}" min="1" 
                       onchange="updateFacturaItem(${index}, 'cantidad', this.value)" 
                       oninput="updateFacturaItem(${index}, 'cantidad', this.value)">
                <input type="number" value="${item.precio.toFixed(2)}" step="0.01" 
                       onchange="updateFacturaItem(${index}, 'precio', this.value)"
                       oninput="updateFacturaItem(${index}, 'precio', this.value)">
                <input type="number" value="${item.iva}" step="0.01" 
                       onchange="updateFacturaItem(${index}, 'iva', this.value)"
                       oninput="updateFacturaItem(${index}, 'iva', this.value)">
                <span>${currencySymbol}${total.toFixed(2)}</span>
                <button type="button" class="btn-remove-item" onclick="removeFacturaItem(${index})">✕</button>
            </div>
        `;
    }).join('');
}

function updateFacturaItem(index, field, value) {
    if (field === 'producto_id') {
        const producto = productos.find(p => p.id === parseInt(value));
        if (producto) {
            facturaItems[index].producto_id = producto.id;
            facturaItems[index].precio = parseFloat(producto.precio);
            facturaItems[index].iva = parseFloat(producto.iva);
        }
    } else if (field === 'cantidad') {
        facturaItems[index].cantidad = parseInt(value) || 1;
    } else if (field === 'precio') {
        facturaItems[index].precio = parseFloat(value) || 0;
    } else if (field === 'iva') {
        facturaItems[index].iva = parseFloat(value) || 0;
    }
    
    renderFacturaItems();
    updateTotales();
}

function updateTotales() {
    let subtotal = 0;
    let totalIva = 0;
    
    facturaItems.forEach(item => {
        const itemSubtotal = item.cantidad * item.precio;
        const itemIva = itemSubtotal * (item.iva / 100);
        subtotal += itemSubtotal;
        totalIva += itemIva;
    });
    
    const total = subtotal + totalIva;
    
    // Obtener símbolo de moneda seleccionada
    const currencySelect = document.getElementById('factura-moneda');
    const currency = currencySelect ? currencySelect.value : 'EUR';
    const getCurrencySymbol = (currency) => {
        const symbols = { 'EUR': '€', 'USD': '$', 'MAD': 'MAD ' };
        return symbols[currency] || '€';
    };
    const currencySymbol = getCurrencySymbol(currency);
    
    document.getElementById('subtotal').textContent = `${currencySymbol}${subtotal.toFixed(2)}`;
    document.getElementById('total-iva').textContent = `${currencySymbol}${totalIva.toFixed(2)}`;
    document.getElementById('total-final').textContent = `${currencySymbol}${total.toFixed(2)}`;
    
    // Agregar listener para actualizar cuando cambie la moneda
    if (currencySelect) {
        currencySelect.removeEventListener('change', updateTotales);
        currencySelect.addEventListener('change', updateTotales);
    }
}

function updateFacturaSelectors() {
    const select = document.getElementById('factura-cliente');
    select.innerHTML = '<option value="">Seleccionar cliente...</option>' +
        clientes.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
}

// Funciones helper para mostrar/ocultar errores en factura
function showFacturaError(message) {
    const errorDiv = document.getElementById('factura-error-message');
    if (errorDiv) {
        errorDiv.textContent = '❌ ' + message;
        errorDiv.className = 'error-message';
        errorDiv.style.display = 'block';
        errorDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
        alert('Error: ' + message);
    }
}

function showFacturaSuccess(message) {
    const errorDiv = document.getElementById('factura-error-message');
    if (errorDiv) {
        errorDiv.textContent = '✅ ' + message;
        errorDiv.className = 'success-message';
        errorDiv.style.display = 'block';
    }
}

function hideFacturaError() {
    const errorDiv = document.getElementById('factura-error-message');
    if (errorDiv) {
        errorDiv.style.display = 'none';
    }
}

// Función para resetear el formulario de factura
function resetFacturaForm() {
    document.getElementById('form-factura').reset();
    document.getElementById('factura-fecha').valueAsDate = new Date();
    document.getElementById('factura-moneda').value = configuracion.moneda_defecto || 'EUR';
    document.getElementById('factura-metodo-pago').value = 'Efectivo';
    facturaItems = [];
    renderFacturaItems();
    updateTotales();
    // Recargar clientes para asegurar que el selector esté actualizado
    updateFacturaSelectors();
}

function showFacturasMessage(type, message) {
    const box = document.getElementById('facturas-message');
    if (!box) return;
    box.textContent = message;
    box.className = `inline-message ${type}`;
    box.style.display = 'block';
    setTimeout(() => {
        box.style.display = 'none';
    }, 3500);
}

// Descargar PDF
function downloadPDF(facturaId) {
    window.open(`${API_URL}/facturas/${facturaId}/pdf`, '_blank');
}

// Marcar como pagada sin recargar toda la página
async function markFacturaPagada(facturaId) {
    try {
        const response = await fetch(`${API_URL}/facturas/${facturaId}/marcar-pagada`, { method: 'POST' });
        const result = await response.json();
        if (response.ok && result.ok) {
            // Actualizar estado local y re-render
            facturas = facturas.map(f => f.id === facturaId ? { ...f, estado: 'PAGADA' } : f);
            renderFacturas();
            showSuccess('Factura marcada como pagada');
        } else {
            showError(result.error || 'No se pudo marcar la factura');
        }
    } catch (error) {
        console.error('Error marcando factura pagada:', error);
        showError('Error de red al marcar la factura');
    }
}

// Enviar factura por email (simulado, endpoint preparado para producción)
async function sendInvoiceEmail(facturaId) {
    const factura = facturas.find(f => f.id === facturaId);
    if (!factura) {
        showError('No se encontró la factura seleccionada');
        return;
    }
    
    const destino = factura.cliente_email;
    if (!destino) {
        showError('El cliente no tiene email registrado');
        return;
    }
    
    try {
        const response = await fetch(`${API_URL}/facturas/${facturaId}/enviar-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: destino })
        });
        const result = await response.json();
        
        if (response.ok && result.ok) {
            showSuccess('Factura enviada por email (simulado)');
        } else {
            showError(result.error || 'No se pudo enviar el email');
        }
    } catch (error) {
        console.error('Error enviando email:', error);
        showError('Error de red al enviar el email');
    }
}

// Enviar factura vía WhatsApp (solo frontend)
function sendWhatsapp(facturaId) {
    const factura = facturas.find(f => f.id === facturaId);
    if (!factura) {
        showError('No se encontró la factura seleccionada');
        return;
    }
    
    const telefonoRaw = factura.cliente_telefono || '';
    // Sanitizamos eliminando espacios y símbolos, conservando dígitos y +
    const telefonoSanitizado = telefonoRaw.replace(/[^\d+]/g, '');
    
    if (!telefonoSanitizado) {
        showError('No se puede enviar la factura por WhatsApp porque el cliente no tiene teléfono registrado.');
        return;
    }
    
    const currencySymbol = getCurrencySymbol(factura.currency || 'EUR');
    const totalTexto = `${currencySymbol}${parseFloat(factura.total).toFixed(2)} ${factura.currency || 'EUR'}`;
    // Comentario clave: construimos el mensaje y luego lo codificamos para URL
    const mensaje = `Hola ${factura.cliente_nombre}, te envío la factura ${factura.numero} por un importe de ${totalTexto}. Gracias por confiar en RimTech Facturación Inteligente.`;
    const url = `https://wa.me/${telefonoSanitizado}?text=${encodeURIComponent(mensaje)}`;
    
    // Comentario clave: abrimos en nueva pestaña para que el usuario confirme el envío en WhatsApp
    window.open(url, '_blank');
    showSuccess('Abriendo WhatsApp para enviar la factura');
}

// Cargar estadísticas
async function loadStats() {
    await Promise.all([
        loadTopClientes(),
        loadFacturacionMensual()
    ]);
}

async function loadTopClientes() {
    try {
        const response = await fetch(`${API_URL}/stats/top-clients`);
        const topClientes = await response.json();
        renderTopClientes(topClientes);
    } catch (error) {
        console.error('Error cargando top clientes:', error);
    }
}

async function loadFacturacionMensual() {
    try {
        const response = await fetch(`${API_URL}/stats/monthly`);
        const facturacionMensual = await response.json();
        renderFacturacionMensual(facturacionMensual);
    } catch (error) {
        console.error('Error cargando facturación mensual:', error);
    }
}

function renderTopClientes(topClientes) {
    const container = document.getElementById('top-clientes');
    if (topClientes.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #999; padding: 20px;">No hay datos disponibles</p>';
        return;
    }
    
    container.innerHTML = topClientes.map((cliente, index) => `
        <div class="stat-item">
            <div>
                <strong>${index + 1}. ${cliente.nombre}</strong>
                <p style="margin: 5px 0; color: #666;">${cliente.total_facturas} factura(s)</p>
            </div>
            <div style="font-size: 1.2em; font-weight: bold; color: #667eea;">
                €${parseFloat(cliente.total_facturado).toFixed(2)}
            </div>
        </div>
    `).join('');
}

function renderFacturacionMensual(facturacionMensual) {
    const container = document.getElementById('facturacion-mensual');
    if (facturacionMensual.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #999; padding: 20px;">No hay datos disponibles</p>';
        return;
    }
    
    const meses = {
        '01': 'Enero', '02': 'Febrero', '03': 'Marzo', '04': 'Abril',
        '05': 'Mayo', '06': 'Junio', '07': 'Julio', '08': 'Agosto',
        '09': 'Septiembre', '10': 'Octubre', '11': 'Noviembre', '12': 'Diciembre'
    };
    
    container.innerHTML = facturacionMensual.map(item => {
        const [año, mes] = item.mes.split('-');
        const nombreMes = meses[mes] || mes;
        return `
        <div class="stat-item">
            <div>
                <strong>${nombreMes} ${año}</strong>
                <p style="margin: 5px 0; color: #666;">${item.total_facturas} factura(s)</p>
            </div>
            <div style="font-size: 1.2em; font-weight: bold; color: #667eea;">
                €${parseFloat(item.total_facturado).toFixed(2)}
            </div>
        </div>
    `;
    }).join('');
}

