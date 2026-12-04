
const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

const FRONTEND_DIR = path.join(__dirname, "../frontend");
const DB_FILE = path.join(__dirname, "db.json");

// CONFIGURAÇÕES
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// BANCO
function readDB() {
    if (!fs.existsSync(DB_FILE)) {
        throw new Error("db.json não encontrado: " + DB_FILE);
    }

    const conteudo = fs.readFileSync(DB_FILE, "utf8");

    let db;

    try {
        db = JSON.parse(conteudo);
    } catch (erro) {
        console.error("JSON INVÁLIDO:", erro.message);
        throw new Error("Corrija o JSON do arquivo db.json.");
    }

    const tabelas = [
        "usuarios",
        "pacientes",
        "triagens",
        "consultas",
        "chamadas",
        "estoque",
        "historicoEstoque"
    ];

    tabelas.forEach(nome => {
        if (!Array.isArray(db[nome])) {
            db[nome] = [];
        }
    });

    return db;
}

function writeDB(db) {
    const temporario = DB_FILE + ".tmp";

    fs.writeFileSync(
        temporario,
        JSON.stringify(db, null, 2),
        "utf8"
    );

    fs.renameSync(temporario, DB_FILE);
}

function gerarId(lista) {
    let id = Date.now();

    while (lista.some(item => String(item.id) === String(id))) {
        id++;
    }

    return id;
}

function registrarHistorico(db, dados) {
    db.historicoEstoque.unshift({
        id: gerarId(db.historicoEstoque),
        ...dados,
        data: new Date().toISOString()
    });

    db.historicoEstoque =
        db.historicoEstoque.slice(0, 100);
}

// VERIFICAR BANCO AO INICIAR
try {
    const db = readDB();
    console.log("Banco conectado!");
    console.log("Usuários encontrados:", db.usuarios.length);
} catch (erro) {
    console.error("ERRO NO BANCO:", erro.message);
    process.exit(1);
}

// FRONTEND
app.get("/", (req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, "index.html"));
});

app.use(express.static(FRONTEND_DIR));

// ATENDIMENTO
app.post("/atendimento", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();

        if (!nome) {
            return res.status(400).json({
                erro: "Informe o nome."
            });
        }

        const db = readDB();

        const paciente = {
            id: gerarId(db.pacientes),
            nome,
            cpf: String(req.body.cpf || "").trim(),
            tipo: String(req.body.tipo || "Particular"),
            status: "aguardando_triagem",
            createdAt: new Date().toISOString()
        };

        db.pacientes.push(paciente);
        writeDB(db);

        res.status(201).json({
            sucesso: true,
            paciente
        });
    } catch (erro) {
        console.error(erro);
        res.status(500).json({ erro: erro.message });
    }
});

app.get("/atendimento", (req, res) => {
    try {
        const db = readDB();

        const lista = [
            ...db.pacientes,
            ...db.triagens
        ];

        const unicos = [
            ...new Map(
                lista.map(p => [String(p.id), p])
            ).values()
        ];

        res.json(unicos);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// TRIAGEM
app.post("/triagem", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();

        if (!nome) {
            return res.status(400).json({
                erro: "Informe o nome."
            });
        }

        const db = readDB();
        const temperatura = Number(req.body.temperatura);
        const saturacao = Number(req.body.saturacao);

        const sintoma = String(
            req.body.sintoma || req.body.sintomas || ""
        ).trim().toLowerCase();

        let risco = "verde";

        if (
            ["infarto", "avc", "hemorragia"].includes(sintoma) ||
            (Number.isFinite(temperatura) && temperatura >= 39) ||
            (Number.isFinite(saturacao) && saturacao > 0 && saturacao < 92)
        ) {
            risco = "vermelho";
        } else if (
            (Number.isFinite(temperatura) && temperatura >= 38) ||
            ["febre", "dor", "falta_ar"].includes(sintoma)
        ) {
            risco = "amarelo";
        }

        const triagem = {
            ...req.body,
            id: gerarId(db.triagens),
            nome,
            risco,
            status: "aguardando_medico",
            createdAt: new Date().toISOString()
        };

        db.triagens.push(triagem);
        writeDB(db);

        res.status(201).json({
            sucesso: true,
            triagem
        });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.get("/triagens", (req, res) => {
    try {
        res.json(readDB().triagens);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// CONSULTAS
app.post("/consulta", (req, res) => {
    try {
        const db = readDB();

        const consulta = {
            id: gerarId(db.consultas),
            paciente: String(req.body.paciente || "").trim(),
            diagnostico: String(req.body.diagnostico || "").trim(),
            medicacao: String(req.body.medicacao || "").trim(),
            obs: String(req.body.obs || "").trim(),
            createdAt: new Date().toISOString()
        };

        if (!consulta.paciente) {
            return res.status(400).json({
                erro: "Informe o paciente."
            });
        }

        db.consultas.push(consulta);
        writeDB(db);

        res.status(201).json({ sucesso: true, consulta });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.get("/medicacoes", (req, res) => {
    try {
        res.json(readDB().consultas);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.get("/lista-medicacoes", (req, res) => {
    res.json([
        "Dipirona",
        "Paracetamol",
        "Ibuprofeno",
        "Amoxicilina",
        "Azitromicina",
        "Loratadina",
        "Omeprazol",
        "Buscopan",
        "Dramin",
        "Soro fisiológico"
    ]);
});

// USUÁRIOS
app.get("/usuarios", (req, res) => {
    try {
        const db = readDB();

        const usuarios = db.usuarios.map(
            ({ senha, ...usuario }) => usuario
        );

        res.set("Cache-Control", "no-store");
        res.json(usuarios);
    } catch (erro) {
        console.error("Erro ao listar usuários:", erro);
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/usuarios", (req, res) => {
    try {
        const usuario = String(req.body.usuario || "").trim();
        const senha = String(req.body.senha || "");
        const tipo = String(req.body.tipo || "").trim().toLowerCase();

        if (!usuario || !senha || !tipo) {
            return res.status(400).json({
                erro: "Preencha todos os campos."
            });
        }

        if (!["atendimento", "triagem", "medico"].includes(tipo)) {
            return res.status(400).json({
                erro: "Setor inválido."
            });
        }

        const db = readDB();

        const existe = db.usuarios.some(
            u => String(u.usuario).toLowerCase() === usuario.toLowerCase()
        );

        if (existe) {
            return res.status(409).json({
                erro: "Usuário já cadastrado."
            });
        }

        const novo = {
            id: gerarId(db.usuarios),
            usuario,
            senha,
            tipo
        };

        db.usuarios.push(novo);
        writeDB(db);

        res.status(201).json({
            sucesso: true,
            usuario: {
                id: novo.id,
                usuario: novo.usuario,
                tipo: novo.tipo
            }
        });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/login", (req, res) => {
    try {
        const db = readDB();

        const usuario = String(req.body.usuario || "").trim();
        const senha = String(req.body.senha || "");

        const encontrado = db.usuarios.find(u =>
            String(u.usuario).toLowerCase() === usuario.toLowerCase() &&
            u.senha === senha
        );

        if (!encontrado) {
            return res.status(401).json({
                erro: "Usuário ou senha inválidos."
            });
        }

        const { senha: senhaArmazenada, ...dados } = encontrado;

        res.json(dados);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// TV
app.get("/TV/chamada", (req, res) => {
    try {
        const db = readDB();

        res.set("Cache-Control", "no-store");

        res.json({
            chamada: db.chamadas[0] || null,
            historico: db.chamadas.slice(0, 10)
        });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/TV/chamar", (req, res) => {
    try {
        const paciente = String(req.body.paciente || "").trim();

        if (!paciente) {
            return res.status(400).json({
                erro: "Informe o paciente."
            });
        }

        const db = readDB();

        const chamada = {
            id: gerarId(db.chamadas),
            paciente,
            localTipo: String(req.body.localTipo || "GUICHÊ"),
            localNumero: String(req.body.localNumero || "01"),
            data: new Date().toISOString()
        };

        db.chamadas.unshift(chamada);
        db.chamadas = db.chamadas.slice(0, 10);

        writeDB(db);

        res.status(201).json({
            sucesso: true,
            chamada
        });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// ESTOQUE
app.get("/estoque", (req, res) => {
    try {
        res.json(readDB().estoque);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.get("/estoque/historico", (req, res) => {
    try {
        res.json(readDB().historicoEstoque);
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.post("/estoque", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();
        const unidade = String(req.body.unidade || "").trim();
        const categoria = String(req.body.categoria || "").trim();
        const quantidade = Number(req.body.quantidade);

        if (!nome || !unidade || !categoria) {
            return res.status(400).json({
                erro: "Preencha todos os campos."
            });
        }

        if (!Number.isInteger(quantidade) || quantidade <= 0) {
            return res.status(400).json({
                erro: "Quantidade inválida."
            });
        }

        const db = readDB();

        if (db.estoque.some(m =>
            String(m.nome).toLowerCase() === nome.toLowerCase()
        )) {
            return res.status(409).json({
                erro: "Medicamento já cadastrado."
            });
        }

        const medicamento = {
            id: gerarId(db.estoque),
            nome,
            quantidade,
            unidade,
            categoria,
            createdAt: new Date().toISOString()
        };

        db.estoque.push(medicamento);

        registrarHistorico(db, {
            medicamentoId: medicamento.id,
            nome,
            tipo: "cadastro",
            quantidade,
            unidade,
            responsavel: String(req.body.responsavel || "Almoxarifado")
        });

        writeDB(db);

        res.status(201).json({ sucesso: true, medicamento });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.patch("/estoque/:id", (req, res) => {
    try {
        const quantidade = Number(req.body.quantidade);

        if (!Number.isInteger(quantidade) || quantidade === 0) {
            return res.status(400).json({
                erro: "Quantidade inválida."
            });
        }

        const db = readDB();

        const medicamento = db.estoque.find(
            m => String(m.id) === String(req.params.id)
        );

        if (!medicamento) {
            return res.status(404).json({
                erro: "Medicamento não encontrado."
            });
        }

        const novaQuantidade =
            Number(medicamento.quantidade) + quantidade;

        if (novaQuantidade < 0) {
            return res.status(400).json({
                erro: "Estoque insuficiente."
            });
        }

        medicamento.quantidade = novaQuantidade;
        medicamento.updatedAt = new Date().toISOString();

        registrarHistorico(db, {
            medicamentoId: medicamento.id,
            nome: medicamento.nome,
            tipo: quantidade > 0 ? "entrada" : "retirada",
            quantidade: Math.abs(quantidade),
            unidade: medicamento.unidade,
            responsavel: String(req.body.responsavel || "Almoxarifado"),
            observacao: String(req.body.observacao || "")
        });

        writeDB(db);

        res.json({ sucesso: true, medicamento });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

app.delete("/estoque/:id", (req, res) => {
    try {
        const db = readDB();

        const indice = db.estoque.findIndex(
            m => String(m.id) === String(req.params.id)
        );

        if (indice === -1) {
            return res.status(404).json({
                erro: "Medicamento não encontrado."
            });
        }

        const [medicamento] = db.estoque.splice(indice, 1);

        registrarHistorico(db, {
            medicamentoId: medicamento.id,
            nome: medicamento.nome,
            tipo: "exclusao",
            quantidade: medicamento.quantidade,
            unidade: medicamento.unidade,
            responsavel: "Almoxarifado"
        });

        writeDB(db);

        res.json({ sucesso: true });
    } catch (erro) {
        res.status(500).json({ erro: erro.message });
    }
});

// STATUS
app.get("/status", (req, res) => {
    try {
        const db = readDB();

        res.json({
            funcionando: true,
            banco: "conectado",
            usuarios: db.usuarios.length,
            pacientes: db.pacientes.length,
            data: new Date().toISOString()
        });
    } catch (erro) {
        res.status(500).json({
            funcionando: false,
            banco: "erro",
            erro: erro.message
        });
    }
});

// ROTAS NÃO ENCONTRADAS
app.use((req, res) => {
    res.status(404).json({
        erro: `Rota não encontrada: ${req.method} ${req.originalUrl}`
    });
});

// ERROS
app.use((erro, req, res, next) => {
    console.error("Erro:", erro);

    if (res.headersSent) return next(erro);

    res.status(500).json({
        erro: "Erro interno no servidor."
    });
});

// INICIAR
app.listen(PORT, "0.0.0.0", () => {
    console.log("================================");
    console.log("HOSPITAL SYSTEM INICIADO");
    console.log("PORTA:", PORT);
    console.log("BANCO:", DB_FILE);
    console.log("================================");
});
