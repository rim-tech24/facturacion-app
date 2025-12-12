const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const nodemailer = require('nodemailer');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('public'));

// Inicializar base de datos
const db = new sqlite3.Database('facturacion.db', (err) => {
    if (err) {
        console.error('Error al conectar con la base de datos:', err.message);
    } else {
        console.log('Conectado a la base de datos SQLite');
        initDatabase();
    }
});

// Crear tablas
function initDatabase() {
    db.serialize(() => {
        // Tabla de clientes
        db.run(`CREATE TABLE IF NOT EXISTS clientes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            email TEXT,
            telefono TEXT,
            direccion TEXT,
            nif TEXT,
            fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Tabla de productos
        db.run(`CREATE TABLE IF NOT EXISTS productos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            descripcion TEXT,
            precio REAL NOT NULL,
            iva REAL DEFAULT 21,
            fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Tabla de facturas
        db.run(`CREATE TABLE IF NOT EXISTS facturas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            numero TEXT UNIQUE NOT NULL,
            cliente_id INTEGER NOT NULL,
            fecha DATE NOT NULL,
            fecha_vencimiento DATE,
            subtotal REAL NOT NULL,
            iva REAL NOT NULL,
            total REAL NOT NULL,
            estado TEXT DEFAULT 'PENDIENTE',
            metodo_pago TEXT DEFAULT 'Efectivo',
            currency TEXT DEFAULT 'EUR',
            notas TEXT,
            fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (cliente_id) REFERENCES clientes(id)
        )`);
        
        // Migración: agregar columnas si no existen (para bases de datos existentes)
        db.run(`ALTER TABLE facturas ADD COLUMN metodo_pago TEXT DEFAULT 'Efectivo'`, (err) => {
            // Ignorar error si la columna ya existe
        });
        db.run(`ALTER TABLE facturas ADD COLUMN currency TEXT DEFAULT 'EUR'`, (err) => {
            // Ignorar error si la columna ya existe
        });
        db.run(`ALTER TABLE facturas ADD COLUMN estado TEXT DEFAULT 'PENDIENTE'`, (err) => {
            // Ignorar error si la columna ya existe
        });
        // Normalizar estado existente a mayúsculas
        db.run(`UPDATE facturas SET estado = 'PENDIENTE' WHERE estado IS NULL OR LOWER(estado) = 'pendiente'`);

        // Tabla de items de factura
        db.run(`CREATE TABLE IF NOT EXISTS factura_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            factura_id INTEGER NOT NULL,
            producto_id INTEGER NOT NULL,
            cantidad INTEGER NOT NULL,
            precio_unitario REAL NOT NULL,
            iva REAL NOT NULL,
            subtotal REAL NOT NULL,
            total REAL NOT NULL,
            FOREIGN KEY (factura_id) REFERENCES facturas(id),
            FOREIGN KEY (producto_id) REFERENCES productos(id)
        )`);

        // Tabla de configuración de empresa
        db.run(`CREATE TABLE IF NOT EXISTS configuracion (
            id INTEGER PRIMARY KEY,
            nombre_empresa TEXT,
            nif TEXT,
            direccion TEXT,
            moneda_defecto TEXT,
            iva_defecto REAL
        )`, (err) => {
            if (err) {
                console.error('Error creando tabla configuracion:', err);
            } else {
                // Insertar fila inicial si no existe
                db.get('SELECT COUNT(*) as total FROM configuracion WHERE id = 1', (err, row) => {
                    if (err) {
                        console.error('Error consultando configuracion:', err);
                    } else if (row.total === 0) {
                        db.run(
                            `INSERT INTO configuracion (id, nombre_empresa, nif, direccion, moneda_defecto, iva_defecto)
                             VALUES (1, 'RimTech Facturación Inteligente', 'N/A', 'Dirección no configurada', 'EUR', 21)`,
                            (err) => {
                                if (err) {
                                    console.error('Error insertando configuración por defecto:', err);
                                }
                            }
                        );
                    }
                });
            }
        });
    });
}

// ========== FUNCIÓN PARA GENERAR NÚMERO DE FACTURA ==========
/**
 * Genera el siguiente número de factura disponible
 * Consulta la última factura por ID para obtener el número más reciente
 * Extrae la parte numérica y la incrementa
 * 
 * @param {Function} callback - Función callback (err, numero)
 */
function generarSiguienteNumeroFactura(callback) {
    // Obtener todas las facturas para encontrar el número más alto
    // Usamos ORDER BY id DESC para obtener la más reciente primero,
    // pero también ordenamos por número para asegurar que obtenemos el más alto
    db.get(
        `SELECT numero FROM facturas 
         WHERE numero LIKE 'FAC-%' 
         ORDER BY CAST(SUBSTR(numero, 5) AS INTEGER) DESC, id DESC
         LIMIT 1`,
        (err, row) => {
            if (err) {
                console.error('Error al consultar última factura:', err);
                return callback(new Error(`Error al consultar última factura: ${err.message}`));
            }
            
            // Si no hay facturas, empezar con FAC-000001
            if (!row || !row.numero) {
                console.log('No hay facturas existentes, usando FAC-000001');
                return callback(null, 'FAC-000001');
            }
            
            const ultimoNumero = row.numero;
            console.log(`Última factura encontrada: ${ultimoNumero}`);
            
            // Extraer la parte numérica del formato "FAC-000001"
            // Buscar el guión y tomar todo después de él
            const partes = ultimoNumero.split('-');
            if (partes.length !== 2 || partes[0] !== 'FAC') {
                console.error(`Formato de número inválido: ${ultimoNumero}`);
                return callback(new Error(`Formato de número de factura inválido: ${ultimoNumero}`));
            }
            
            const numeroStr = partes[1]; // "000001"
            
            // Convertir a número entero
            const numeroActual = parseInt(numeroStr, 10);
            
            if (isNaN(numeroActual) || numeroActual <= 0) {
                console.error(`No se pudo convertir el número o es inválido: ${numeroStr}`);
                return callback(new Error(`No se pudo extraer el número de: ${ultimoNumero}`));
            }
            
            // Incrementar en 1
            const siguienteNumero = numeroActual + 1;
            
            // Formatear con ceros a la izquierda (6 dígitos)
            const siguienteNumeroFormateado = String(siguienteNumero).padStart(6, '0');
            const nuevoNumero = `FAC-${siguienteNumeroFormateado}`;
            
            console.log(`Número actual: ${numeroActual}, Siguiente número: ${nuevoNumero}`);
            callback(null, nuevoNumero);
        }
    );
}

// ========== API CLIENTES ==========
app.get('/api/clientes', (req, res) => {
    db.all('SELECT * FROM clientes ORDER BY nombre', (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

app.post('/api/clientes', (req, res) => {
    const { nombre, email, telefono, direccion, nif } = req.body;
    
    console.log('POST /api/clientes recibido:', req.body);
    
    // Validar que el nombre sea obligatorio
    if (!nombre || nombre.trim() === '') {
        console.log('Error: nombre vacío');
        return res.status(400).json({ error: 'El nombre es obligatorio' });
    }
    
    db.run(
        'INSERT INTO clientes (nombre, email, telefono, direccion, nif) VALUES (?, ?, ?, ?, ?)',
        [nombre.trim(), email || null, telefono || null, direccion || null, nif || null],
        function(err) {
            if (err) {
                console.error('Error insertando cliente:', err);
                res.status(500).json({ error: err.message });
            } else {
                console.log('Cliente insertado exitosamente, ID:', this.lastID);
                res.json({ id: this.lastID, nombre, email, telefono, direccion, nif });
            }
        }
    );
});

app.delete('/api/clientes/:id', (req, res) => {
    db.run('DELETE FROM clientes WHERE id = ?', [req.params.id], (err) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json({ message: 'Cliente eliminado' });
        }
    });
});

// ========== API PRODUCTOS ==========
app.get('/api/productos', (req, res) => {
    db.all('SELECT * FROM productos ORDER BY nombre', (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

app.post('/api/productos', (req, res) => {
    const { nombre, descripcion, precio, iva } = req.body;
    db.run(
        'INSERT INTO productos (nombre, descripcion, precio, iva) VALUES (?, ?, ?, ?)',
        [nombre, descripcion, precio, iva || 21],
        function(err) {
            if (err) {
                res.status(500).json({ error: err.message });
            } else {
                res.json({ id: this.lastID, nombre, descripcion, precio, iva: iva || 21 });
            }
        }
    );
});

app.delete('/api/productos/:id', (req, res) => {
    db.run('DELETE FROM productos WHERE id = ?', [req.params.id], (err) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json({ message: 'Producto eliminado' });
        }
    });
});

// ========== API FACTURAS ==========
app.get('/api/facturas', (req, res) => {
    const query = `
        SELECT f.*, 
               c.nombre as cliente_nombre, 
               c.email as cliente_email,
               c.telefono as cliente_telefono,
               c.nif as cliente_nif
        FROM facturas f
        JOIN clientes c ON f.cliente_id = c.id
        ORDER BY f.fecha DESC, f.numero DESC
    `;
    db.all(query, (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

// Marcar factura como pagada
app.post('/api/facturas/:id/marcar-pagada', (req, res) => {
    const facturaId = req.params.id;
    db.run(`UPDATE facturas SET estado = 'PAGADA' WHERE id = ?`, [facturaId], function(err) {
        if (err) {
            console.error('Error marcando factura pagada:', err);
            return res.status(500).json({ error: 'No se pudo actualizar el estado' });
        }
        if (this.changes === 0) {
            return res.status(404).json({ error: 'Factura no encontrada' });
        }
        return res.json({ ok: true, message: 'Factura marcada como pagada' });
    });
});

app.get('/api/facturas/:id', (req, res) => {
    const facturaId = req.params.id;
    
    // Obtener factura
    db.get(
        `SELECT f.*, c.nombre as cliente_nombre, c.email as cliente_email, 
                c.telefono as cliente_telefono, c.direccion as cliente_direccion, c.nif as cliente_nif
         FROM facturas f
         JOIN clientes c ON f.cliente_id = c.id
         WHERE f.id = ?`,
        [facturaId],
        (err, factura) => {
            if (err) {
                res.status(500).json({ error: err.message });
            } else if (!factura) {
                res.status(404).json({ error: 'Factura no encontrada' });
            } else {
                // Obtener items
                db.all(
                    `SELECT fi.*, p.nombre as producto_nombre, p.descripcion as producto_descripcion
                     FROM factura_items fi
                     JOIN productos p ON fi.producto_id = p.id
                     WHERE fi.factura_id = ?`,
                    [facturaId],
                    (err, items) => {
                        if (err) {
                            res.status(500).json({ error: err.message });
                        } else {
                            res.json({ ...factura, items });
                        }
                    }
                );
            }
        }
    );
});

app.post('/api/facturas', (req, res) => {
    console.log('========== POST /api/facturas recibido ==========');
    console.log('Body completo:', JSON.stringify(req.body, null, 2));
    
    const { cliente_id, fecha, fecha_vencimiento, items, notas, metodo_pago, currency, estado } = req.body;
    
    // ========== VALIDACIONES ==========
    console.log('Validando datos...');
    
    // Validar cliente_id
    if (!cliente_id || isNaN(parseInt(cliente_id))) {
        console.error('Error de validación: cliente_id inválido o vacío');
        return res.status(400).json({ error: 'El cliente es obligatorio' });
    }
    
    // Validar fecha
    if (!fecha || fecha.trim() === '') {
        console.error('Error de validación: fecha vacía');
        return res.status(400).json({ error: 'La fecha es obligatoria' });
    }
    
    // Validar items
    if (!items || !Array.isArray(items) || items.length === 0) {
        console.error('Error de validación: items vacío o no es array');
        return res.status(400).json({ error: 'Debe agregar al menos un item a la factura' });
    }
    
    // Validar cada item
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item.producto_id || isNaN(parseInt(item.producto_id))) {
            console.error(`Error de validación: item ${i} - producto_id inválido`);
            return res.status(400).json({ error: `El item ${i + 1} no tiene un producto válido` });
        }
        if (!item.cantidad || isNaN(parseInt(item.cantidad)) || parseInt(item.cantidad) <= 0) {
            console.error(`Error de validación: item ${i} - cantidad inválida`);
            return res.status(400).json({ error: `El item ${i + 1} tiene una cantidad inválida` });
        }
        if (!item.precio_unitario || isNaN(parseFloat(item.precio_unitario)) || parseFloat(item.precio_unitario) <= 0) {
            console.error(`Error de validación: item ${i} - precio_unitario inválido`);
            return res.status(400).json({ error: `El item ${i + 1} tiene un precio inválido` });
        }
        if (item.iva === undefined || item.iva === null || isNaN(parseFloat(item.iva))) {
            console.error(`Error de validación: item ${i} - iva inválido`);
            return res.status(400).json({ error: `El item ${i + 1} tiene un IVA inválido` });
        }
    }
    
    console.log('Validaciones pasadas correctamente');
    
    // Generar número de factura automático
    console.log('Generando número de factura...');
    generarSiguienteNumeroFactura((err, numero) => {
        if (err) {
            console.error('Error al generar número de factura:', err);
            return res.status(500).json({ error: `Error al generar número de factura: ${err.message}` });
        }
        
        console.log(`Número de factura generado: ${numero}`);
        
        // Calcular totales
        console.log('Calculando totales...');
        let subtotal = 0;
        let totalIva = 0;
        
        items.forEach((item, index) => {
            const itemSubtotal = item.cantidad * item.precio_unitario;
            const itemIva = itemSubtotal * (item.iva / 100);
            subtotal += itemSubtotal;
            totalIva += itemIva;
            console.log(`Item ${index + 1}: cantidad=${item.cantidad}, precio=${item.precio_unitario}, subtotal=${itemSubtotal.toFixed(2)}, IVA=${itemIva.toFixed(2)}`);
        });
        
        const total = subtotal + totalIva;
        console.log(`Totales calculados: subtotal=${subtotal.toFixed(2)}, IVA=${totalIva.toFixed(2)}, total=${total.toFixed(2)}`);
        
        // Insertar factura
        console.log('Insertando factura en base de datos...');
        const estadoFactura = (estado || 'PENDIENTE').toUpperCase();
        db.run(
            `INSERT INTO facturas (numero, cliente_id, fecha, fecha_vencimiento, subtotal, iva, total, notas, metodo_pago, currency, estado)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [numero, cliente_id, fecha, fecha_vencimiento || null, subtotal, totalIva, total, notas || null, metodo_pago || 'Efectivo', currency || 'EUR', estadoFactura],
            function(err) {
                if (err) {
                    console.error('Error al insertar factura:', err);
                    return res.status(500).json({ error: `Error al guardar la factura: ${err.message}` });
                }
                
                const facturaId = this.lastID;
                console.log(`Factura insertada con ID: ${facturaId}`);
                
                // Insertar items usando serialización para evitar problemas de concurrencia
                console.log(`Insertando ${items.length} items...`);
                
                // Preparar todos los valores de items
                const itemValues = items.map(item => {
                    const itemSubtotal = item.cantidad * item.precio_unitario;
                    const itemIva = itemSubtotal * (item.iva / 100);
                    const itemTotal = itemSubtotal + itemIva;
                    return {
                        factura_id: facturaId,
                        producto_id: item.producto_id,
                        cantidad: item.cantidad,
                        precio_unitario: item.precio_unitario,
                        iva: item.iva,
                        subtotal: itemSubtotal,
                        total: itemTotal
                    };
                });
                
                // Insertar items secuencialmente
                let itemsInsertados = 0;
                const insertNextItem = (index) => {
                    if (index >= itemValues.length) {
                        // Todos los items insertados correctamente
                        console.log(`Factura ${numero} creada exitosamente con ${itemsInsertados} items`);
                        console.log('========== Fin POST /api/facturas ==========\n');
                        return res.json({ id: facturaId, numero, total });
                    }
                    
                    const itemData = itemValues[index];
                    db.run(
                        `INSERT INTO factura_items (factura_id, producto_id, cantidad, precio_unitario, iva, subtotal, total)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [itemData.factura_id, itemData.producto_id, itemData.cantidad, itemData.precio_unitario, 
                         itemData.iva, itemData.subtotal, itemData.total],
                        function(err) {
                            if (err) {
                                console.error(`Error al insertar item ${index + 1}:`, err);
                                return res.status(500).json({ error: `Error al guardar el item ${index + 1}: ${err.message}` });
                            }
                            
                            itemsInsertados++;
                            console.log(`Item ${index + 1} insertado correctamente`);
                            // Insertar siguiente item
                            insertNextItem(index + 1);
                        }
                    );
                };
                
                // Comenzar inserción del primer item
                insertNextItem(0);
            }
        );
    });
});

// ========== GENERAR PDF ==========
app.get('/api/facturas/:id/pdf', (req, res) => {
    const facturaId = req.params.id;
    
    db.get(
        `SELECT f.*, c.nombre as cliente_nombre, c.email as cliente_email, 
                c.telefono as cliente_telefono, c.direccion as cliente_direccion, c.nif as cliente_nif
         FROM facturas f
         JOIN clientes c ON f.cliente_id = c.id
         WHERE f.id = ?`,
        [facturaId],
        (err, factura) => {
            if (err || !factura) {
                return res.status(404).json({ error: 'Factura no encontrada' });
            }
            
            db.all(
                `SELECT fi.*, p.nombre as producto_nombre, p.descripcion as producto_descripcion
                 FROM factura_items fi
                 JOIN productos p ON fi.producto_id = p.id
                 WHERE fi.factura_id = ?`,
                [facturaId],
                (err, items) => {
                    if (err) {
                        return res.status(500).json({ error: err.message });
                    }

                    db.get(`SELECT * FROM configuracion WHERE id = 1`, (cfgErr, cfg) => {
                        if (cfgErr) {
                            console.error('Error obteniendo configuración para PDF:', cfgErr);
                        }
                        const config = cfg || {};
                        
                        // Generar PDF
                        const doc = new PDFDocument({ margin: 50 });
                        res.setHeader('Content-Type', 'application/pdf');
                        res.setHeader('Content-Disposition', `attachment; filename="factura-${factura.numero}.pdf"`);
                        doc.pipe(res);
                        
                        // Función para obtener símbolo de moneda
                        const getCurrencySymbol = (currency) => {
                            const symbols = { 'EUR': '€', 'USD': '$', 'MAD': 'MAD ' };
                            return symbols[currency] || '€';
                        };
                        const currencySymbol = getCurrencySymbol(factura.currency || 'EUR');
                        
                        // Encabezado
                        doc.fontSize(20).text(config.nombre_empresa || 'RIMTECH - FACTURA', { align: 'right' });
                        doc.fontSize(12).text(`Número: ${factura.numero}`, { align: 'right' });
                        doc.text(`Fecha: ${new Date(factura.fecha).toLocaleDateString('es-ES')}`, { align: 'right' });
                        if (config.nif) doc.text(`NIF: ${config.nif}`, { align: 'right' });
                        if (config.direccion) doc.text(config.direccion, { align: 'right' });
                        doc.moveDown();
                        
                        // Información del cliente
                        doc.fontSize(14).text('Cliente:', { underline: true });
                        doc.fontSize(11).text(factura.cliente_nombre);
                        if (factura.cliente_direccion) doc.text(factura.cliente_direccion);
                        if (factura.cliente_telefono) doc.text(`Tel: ${factura.cliente_telefono}`);
                        if (factura.cliente_email) doc.text(`Email: ${factura.cliente_email}`);
                        if (factura.cliente_nif) doc.text(`NIF: ${factura.cliente_nif}`);
                        doc.moveDown();
                        
                        // Items
                        doc.fontSize(14).text('Detalle:', { underline: true });
                        doc.moveDown(0.5);
                        
                        // Tabla de items
                        let yPos = doc.y;
                        doc.fontSize(10);
                        doc.text('Producto', 50, yPos);
                        doc.text('Cant.', 250, yPos);
                        doc.text('Precio', 300, yPos);
                        doc.text('IVA', 360, yPos);
                        doc.text('Total', 420, yPos);
                        
                        yPos += 20;
                        doc.moveTo(50, yPos).lineTo(550, yPos).stroke();
                        yPos += 10;
                        
                        items.forEach(item => {
                            doc.text(item.producto_nombre, 50, yPos, { width: 200 });
                            doc.text(item.cantidad.toString(), 250, yPos);
                            doc.text(`${currencySymbol}${item.precio_unitario.toFixed(2)}`, 300, yPos);
                            doc.text(`${item.iva}%`, 360, yPos);
                            doc.text(`${currencySymbol}${item.total.toFixed(2)}`, 420, yPos);
                            yPos += 25;
                        });
                        
                        doc.moveDown();
                        
                        // Totales
                        const totalY = doc.y;
                        doc.fontSize(10).font('Helvetica');
                        doc.text(`Subtotal:`, 350, totalY);
                        doc.text(`${currencySymbol}${factura.subtotal.toFixed(2)}`, 450, totalY, { align: 'right' });
                        
                        doc.text(`IVA:`, 350, totalY + 20);
                        doc.text(`${currencySymbol}${factura.iva.toFixed(2)}`, 450, totalY + 20, { align: 'right' });
                        
                        doc.fontSize(12).font('Helvetica-Bold');
                        doc.text(`TOTAL:`, 350, totalY + 40);
                        doc.text(`${currencySymbol}${factura.total.toFixed(2)}`, 450, totalY + 40, { align: 'right' });
                        
                        // Método de pago
                        doc.moveDown();
                        doc.fontSize(10).font('Helvetica');
                        doc.text(`Método de Pago: ${factura.metodo_pago || 'Efectivo'}`, 50, doc.y);
                        
                        if (factura.notas) {
                            doc.moveDown(2);
                            doc.fontSize(10).font('Helvetica');
                            doc.text('Notas:', { underline: true });
                            doc.text(factura.notas);
                        }
                        
                        doc.end();
                    });
                }
            );
        }
    );
});

// ========== ESTADÍSTICAS ==========
app.get('/api/stats/top-clients', (req, res) => {
    const query = `
        SELECT 
            c.id,
            c.nombre,
            COUNT(f.id) as total_facturas,
            COALESCE(SUM(f.total), 0) as total_facturado
        FROM clientes c
        LEFT JOIN facturas f ON c.id = f.cliente_id
        GROUP BY c.id, c.nombre
        ORDER BY total_facturado DESC
        LIMIT 5
    `;
    db.all(query, (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

app.get('/api/stats/monthly', (req, res) => {
    const query = `
        SELECT 
            strftime('%Y-%m', fecha) as mes,
            COUNT(*) as total_facturas,
            COALESCE(SUM(total), 0) as total_facturado
        FROM facturas
        WHERE fecha >= date('now', '-6 months')
        GROUP BY strftime('%Y-%m', fecha)
        ORDER BY mes DESC
    `;
    db.all(query, (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

// ========== CONFIGURACIÓN ==========
app.get('/api/configuracion', (req, res) => {
    db.get('SELECT * FROM configuracion WHERE id = 1', (err, row) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(row || {});
    });
});

app.post('/api/configuracion', (req, res) => {
    const { nombre_empresa, nif, direccion, moneda_defecto, iva_defecto } = req.body;
    db.run(
        `UPDATE configuracion 
         SET nombre_empresa = ?, nif = ?, direccion = ?, moneda_defecto = ?, iva_defecto = ?
         WHERE id = 1`,
        [nombre_empresa || '', nif || '', direccion || '', moneda_defecto || 'EUR', iva_defecto || 21],
        function(err) {
            if (err) {
                console.error('Error actualizando configuración:', err);
                return res.status(500).json({ error: err.message });
            }
            if (this.changes === 0) {
                return res.status(404).json({ error: 'Configuración no encontrada' });
            }
            return res.json({ ok: true });
        }
    );
});

// ========== ENVÍO POR EMAIL ==========
// Configuración de transporter (se configurará con variables de entorno)
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: process.env.SMTP_PORT || 587,
    secure: false, // true para 465, false para otros puertos
    auth: {
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || ''
    }
});

// Endpoint de envío simulado para dejar listo el hook SaaS
app.post('/api/facturas/:id/enviar-email', (req, res) => {
    const facturaId = req.params.id;
    const { email } = req.body || {};

    db.get(
        `SELECT f.*, c.nombre as cliente_nombre, c.email as cliente_email
         FROM facturas f
         JOIN clientes c ON f.cliente_id = c.id
         WHERE f.id = ?`,
        [facturaId],
        (err, factura) => {
            if (err || !factura) {
                console.error('Error obteniendo factura para email simulado:', err);
                return res.status(404).json({ error: 'Factura no encontrada' });
            }
            const destino = email || factura.cliente_email;
            console.log('[SIMULADO] Enviar factura por email', {
                facturaId,
                numero: factura.numero,
                total: factura.total,
                moneda: factura.currency,
                cliente: factura.cliente_nombre,
                destino: destino || 'sin email disponible'
            });
            return res.json({ ok: true, message: 'Email enviado (simulado)' });
        }
    );
});

app.post('/api/facturas/:id/email', async (req, res) => {
    const facturaId = req.params.id;
    const { email } = req.body;
    
    if (!email) {
        return res.status(400).json({ error: 'Email es requerido' });
    }
    
    try {
        // Obtener factura completa
        db.get(
            `SELECT f.*, c.nombre as cliente_nombre, c.email as cliente_email, 
                    c.telefono as cliente_telefono, c.direccion as cliente_direccion, c.nif as cliente_nif
             FROM facturas f
             JOIN clientes c ON f.cliente_id = c.id
             WHERE f.id = ?`,
            [facturaId],
            async (err, factura) => {
                if (err || !factura) {
                    return res.status(404).json({ error: 'Factura no encontrada' });
                }
                
                db.all(
                    `SELECT fi.*, p.nombre as producto_nombre, p.descripcion as producto_descripcion
                     FROM factura_items fi
                     JOIN productos p ON fi.producto_id = p.id
                     WHERE fi.factura_id = ?`,
                    [facturaId],
                    async (err, items) => {
                        if (err) {
                            return res.status(500).json({ error: err.message });
                        }
                        
                        // Generar PDF en memoria
                        const PDFDocument = require('pdfkit');
                        const chunks = [];
                        const doc = new PDFDocument({ margin: 50 });
                        
                        doc.on('data', chunk => chunks.push(chunk));
                        doc.on('end', async () => {
                            const pdfBuffer = Buffer.concat(chunks);
                            
                            // Función para obtener símbolo de moneda
                            const getCurrencySymbol = (currency) => {
                                const symbols = { 'EUR': '€', 'USD': '$', 'MAD': 'MAD ' };
                                return symbols[currency] || '€';
                            };
                            const currencySymbol = getCurrencySymbol(factura.currency || 'EUR');
                            
                            // Configurar email
                            const mailOptions = {
                                from: process.env.SMTP_USER || 'noreply@rimtech.com',
                                to: email,
                                subject: `Factura ${factura.numero} - RimTech`,
                                text: `Adjunto encontrará la factura ${factura.numero} por un total de ${currencySymbol}${factura.total.toFixed(2)}.`,
                                html: `
                                    <h2>Factura ${factura.numero}</h2>
                                    <p>Estimado/a ${factura.cliente_nombre},</p>
                                    <p>Adjunto encontrará la factura ${factura.numero} por un total de <strong>${currencySymbol}${factura.total.toFixed(2)}</strong>.</p>
                                    <p>Gracias por su preferencia.</p>
                                    <p>Saludos,<br>RimTech</p>
                                `,
                                attachments: [
                                    {
                                        filename: `factura-${factura.numero}.pdf`,
                                        content: pdfBuffer
                                    }
                                ]
                            };
                            
                            try {
                                await transporter.sendMail(mailOptions);
                                res.json({ message: 'Factura enviada por email exitosamente' });
                            } catch (emailError) {
                                console.error('Error enviando email:', emailError);
                                res.status(500).json({ error: 'Error al enviar el email. Verifique la configuración SMTP.' });
                            }
                        });
                        
                        // Generar contenido del PDF
                        doc.fontSize(20).text('RIMTECH - FACTURA', { align: 'right' });
                        doc.fontSize(12).text(`Número: ${factura.numero}`, { align: 'right' });
                        doc.text(`Fecha: ${new Date(factura.fecha).toLocaleDateString('es-ES')}`, { align: 'right' });
                        doc.moveDown();
                        
                        doc.fontSize(14).text('Cliente:', { underline: true });
                        doc.fontSize(11).text(factura.cliente_nombre);
                        if (factura.cliente_direccion) doc.text(factura.cliente_direccion);
                        if (factura.cliente_telefono) doc.text(`Tel: ${factura.cliente_telefono}`);
                        if (factura.cliente_email) doc.text(`Email: ${factura.cliente_email}`);
                        if (factura.cliente_nif) doc.text(`NIF: ${factura.cliente_nif}`);
                        doc.moveDown();
                        
                        doc.fontSize(14).text('Detalle:', { underline: true });
                        doc.moveDown(0.5);
                        
                        let yPos = doc.y;
                        doc.fontSize(10);
                        doc.text('Producto', 50, yPos);
                        doc.text('Cant.', 250, yPos);
                        doc.text('Precio', 300, yPos);
                        doc.text('IVA', 360, yPos);
                        doc.text('Total', 420, yPos);
                        
                        yPos += 20;
                        doc.moveTo(50, yPos).lineTo(550, yPos).stroke();
                        yPos += 10;
                        
                        items.forEach(item => {
                            doc.text(item.producto_nombre, 50, yPos, { width: 200 });
                            doc.text(item.cantidad.toString(), 250, yPos);
                            doc.text(`${currencySymbol}${item.precio_unitario.toFixed(2)}`, 300, yPos);
                            doc.text(`${item.iva}%`, 360, yPos);
                            doc.text(`${currencySymbol}${item.total.toFixed(2)}`, 420, yPos);
                            yPos += 25;
                        });
                        
                        doc.moveDown();
                        
                        const totalY = doc.y;
                        doc.fontSize(10).font('Helvetica');
                        doc.text(`Subtotal:`, 350, totalY);
                        doc.text(`${currencySymbol}${factura.subtotal.toFixed(2)}`, 450, totalY, { align: 'right' });
                        doc.text(`IVA:`, 350, totalY + 20);
                        doc.text(`${currencySymbol}${factura.iva.toFixed(2)}`, 450, totalY + 20, { align: 'right' });
                        doc.fontSize(12).font('Helvetica-Bold');
                        doc.text(`TOTAL:`, 350, totalY + 40);
                        doc.text(`${currencySymbol}${factura.total.toFixed(2)}`, 450, totalY + 40, { align: 'right' });
                        
                        doc.moveDown();
                        doc.fontSize(10).font('Helvetica');
                        doc.text(`Método de Pago: ${factura.metodo_pago || 'Efectivo'}`, 50, doc.y);
                        
                        if (factura.notas) {
                            doc.moveDown(2);
                            doc.fontSize(10).font('Helvetica');
                            doc.text('Notas:', { underline: true });
                            doc.text(factura.notas);
                        }
                        
                        doc.end();
                    }
                );
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Iniciar servidor
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
});

