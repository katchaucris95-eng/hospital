
const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

const FRONTEND_DIR = path.join(__dirname, "../frontend");
const DB_FILE = process.env.DB_FILE || path.join(__dirname, "db.json");

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// BANCO DE DADOS

function criarBancoInicial() {
    return {
        usuarios: [],
        pacientes: [],
        triagens: [],
        consultas: [],
        chamadas: [],
        estoque: [],
        historicoEstoque: []
    };
}

function garantirDiretorio() {
    fs.mkdirSync(path.dirname(DB_FILE), {
        recursive: true
    });
}

function readDB() {
    garantirDiretorio();

    if (!fs.existsSync(DB_FILE)) {
        const db = criarBancoInicial();
        writeDB(db);
        return db;
    }

    const conteudo = fs.readFileSync(DB_FILE, "utf8");

    let db;

    try {
        db = conteudo.trim()
            ? JSON.parse(conteudo)
            : criarBancoInicial();
    } catch (erro) {
        throw new Error("Erro: db.json inválido.");
    }

    const inicial = criarBancoInicial();

    for (const chave of Object.keys(inicial)) {
        if (!Array.isArray(db[chave])) {
            db[chave] = [];
        }
    }

    return db;
}

function writeDB(db) {
    garantirDiretorio();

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

// VERIFICAR BANCO

try {
    const db = readDB();

    console.log("Banco carregado:", DB_FILE);
    console.log("Usuários encontrados:", db.usuarios.length);

} catch (erro) {
    console.error("Erro no banco:", erro);
    process.exit(1);
}

// FRONTEND

app.get("/", (req, res) => {
    res.sendFile(
        path.join(FRONTEND_DIR, "index.html")
    );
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
            tipo: String(req.body.tipo || "Atendimento"),
            status: "aguardando_triagem",
            createdAt: new Date().toISOString()
        };

        db.pacientes.push(paciente);
        writeDB(db);

        return res.status(201).json({
            sucesso: true,
            paciente
        });

    } catch (erro) {
        console.error(erro);

        return res.status(500).json({
            erro: "Erro ao salvar atendimento."
        });
    }
});

app.get("/atendimento", (req, res) => {
    try {
        const db = readDB();

        const pacientes = [
            ...db.pacientes,
            ...db.triagens
        ];

        const unicos = [
            ...new Map(
                pacientes.map(p => [String(p.id), p])
            ).values()
        ];

        return res.json(unicos);

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro ao listar atendimento."
        });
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

        const temperatura = Number(
            req.body.temperatura ?? req.body.temp
        );

        const saturacao = Number(req.body.saturacao);

        const sintoma = String(
            req.body.sintoma || req.body.sintomas || ""
        ).trim().toLowerCase();

        let risco = "verde";

        if (
            ["infarto", "avc", "hemorragia"].includes(sintoma) ||
            temperatura >= 39 ||
            (Number.isFinite(saturacao) &&
                saturacao > 0 && saturacao < 92)
        ) {
            risco = "vermelho";
        } else if (
            temperatura >= 38 ||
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

        return res.status(201).json({
            sucesso: true,
            triagem
        });

    } catch (erro) {
        console.error(erro);

        return res.status(500).json({
            erro: "Erro na triagem."
        });
    }
});

app.get("/triagens", (req, res) => {
    try {
        return res.json(readDB().triagens);
    } catch (erro) {
        return res.status(500).json({
            erro: "Erro ao listar triagens."
        });
    }
});

// TV

app.get("/TV/chamada", (req, res) => {
    try {
        const db = readDB();

        res.set("Cache-Control", "no-store");

        return res.json({
            chamada: db.chamadas[0] || null,
            historico: db.chamadas.slice(0, 10)
        });

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro na TV."
        });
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

        return res.status(201).json({
            sucesso: true,
            chamada
        });

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro ao chamar."
        });
    }
});

// CONSULTAS

app.post("/consulta", (req, res) => {
    try {
        const paciente = String(req.body.paciente || "").trim();

        if (!paciente) {
            return res.status(400).json({
                erro: "Informe o paciente."
            });
        }

        const db = readDB();

        const consulta = {
            id: gerarId(db.consultas),
            paciente,
            diagnostico: String(req.body.diagnostico || ""),
            medicacao: String(req.body.medicacao || ""),
            obs: String(req.body.obs || ""),
            createdAt: new Date().toISOString()
        };

        db.consultas.push(consulta);
        writeDB(db);

        return res.status(201).json({
            sucesso: true,
            consulta
        });

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro na consulta."
        });
    }
});

app.get("/medicacoes", (req, res) => {
    return res.json(readDB().consultas);
});

app.get("/lista-medicacoes", (req, res) => {
    return res.json([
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

        const existe = db.usuarios.some(u =>
            String(u.usuario).toLowerCase() === usuario.toLowerCase()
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

        return res.status(201).json({
            sucesso: true,
            usuario: {
                id: novo.id,
                usuario: novo.usuario,
                tipo: novo.tipo
            }
        });

    } catch (erro) {
        console.error(erro);

        return res.status(500).json({
            erro: "Erro ao cadastrar usuário."
        });
    }
});

app.get("/usuarios", (req, res) => {
    try {
        const db = readDB();

        res.set("Cache-Control", "no-store");

        return res.json(
            db.usuarios.map(({ senha, ...usuario }) => usuario)
        );

    } catch (erro) {
        console.error(erro);

        return res.status(500).json({
            erro: "Erro ao listar usuários."
        });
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

        const {
            senha: senhaArmazenada,
            ...dadosUsuario
        } = encontrado;

        return res.json(dadosUsuario);

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro no login."
        });
    }
});

// ESTOQUE

app.get("/estoque", (req, res) => {
    try {
        return res.json(readDB().estoque);
    } catch (erro) {
        return res.status(500).json({
            erro: "Erro no estoque."
        });
    }
});

app.get("/estoque/historico", (req, res) => {
    try {
        return res.json(readDB().historicoEstoque);
    } catch (erro) {
        return res.status(500).json({
            erro: "Erro no histórico."
        });
    }
});

app.post("/estoque", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();
        const unidade = String(req.body.unidade || "").trim();
        const categoria = String(req.body.categoria || "").trim();
        const quantidade = Number(req.body.quantidade);

        if (!nome || !unidade || !categoria ||
            !Number.isInteger(quantidade) || quantidade <= 0) {
            return res.status(400).json({
                erro: "Confira os dados do medicamento."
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

        return res.status(201).json({
            sucesso: true,
            medicamento
        });

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro ao cadastrar medicamento."
        });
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

        const novaQuantidade = Number(medicamento.quantidade) + quantidade;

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

        return res.json({
            sucesso: true,
            medicamento
        });

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro ao atualizar estoque."
        });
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

        return res.json({
            sucesso: true,
            mensagem: "Medicamento removido."
        });

    } catch (erro) {
        return res.status(500).json({
            erro: "Erro ao excluir medicamento."
        });
    }
});

// STATUS

app.get("/status", (req, res) => {
    try {
        const db = readDB();

        return res.json({
            funcionando: true,
            mensagem: "Hospital System funcionando.",
            banco: true,
            quantidadeUsuarios: db.usuarios.length,
            data: new Date().toISOString()
        });

    } catch (erro) {
        return res.status(500).json({
            funcionando: false,
            erro: erro.message
        });
    }
});

// ERROS

app.use((req, res) => {
    res.status(404).json({
        erro: `Rota não encontrada: ${req.method} ${req.originalUrl}`
    });
});

app.use((erro, req, res, next) => {
    console.error(erro);

    if (res.headersSent) {
        return next(erro);
    }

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

