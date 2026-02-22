import { Router } from "express";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { mutateStore, readStore } from "../data/store.js";
import { requireAdmin } from "../middleware/auth.js";
import { getSupabaseAdminClient } from "../supabase/client.js";
import { readLocalization, upsertLocalizationEntry } from "../data/localizationStore.js";
import { config } from "../config.js";

export const adminRouter = Router();
adminRouter.use(requireAdmin);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024
  }
});
const uploadFolder = "admin-uploads";

function ensureAdminData(store) {
  return {
    ...store,
    adminData: {
      stats: Array.isArray(store.adminData?.stats) ? store.adminData.stats : [],
      billingRecords: Array.isArray(store.adminData?.billingRecords) ? store.adminData.billingRecords : []
    }
  };
}

function mapStatRow(row) {
  return {
    id: row.id,
    title: row.title,
    metricType: row.metric_type,
    value: Number(row.value),
    recordedAt: row.recorded_at,
    note: row.note || "",
    createdAt: row.created_at
  };
}

function mapBillingRow(row) {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    partnerName: row.partner_name,
    category: row.category || "egyeb",
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    issuedAt: row.issued_at,
    dueAt: row.due_at,
    paidAt: row.paid_at,
    note: row.note || "",
    createdAt: row.created_at
  };
}

function canUpdateStatus(nextStatus) {
  return nextStatus === "paid" || nextStatus === "issued";
}

function isMissingCategoryColumn(error) {
  const msg = String(error?.message || "");
  return msg.includes("'category' column") || msg.includes("admin_billing_records.category") || msg.includes("column category does not exist");
}

function sanitizeFileName(name) {
  return String(name || "image")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_");
}

function mapStorageImageItem(supabase, bucketName, folder, item) {
  const filePath = `${folder}/${item.name}`;
  const { data } = supabase.storage.from(bucketName).getPublicUrl(filePath);
  return {
    id: filePath,
    path: filePath,
    name: item.name,
    publicUrl: data.publicUrl,
    size: item.metadata?.size || 0,
    mimeType: item.metadata?.mimetype || "",
    createdAt: item.created_at || null,
    updatedAt: item.updated_at || null
  };
}

/**
 * @swagger
 * /api/admin/images:
 *   get:
 *     summary: List uploaded admin images from Supabase bucket
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of images
 *       500:
 *         description: Supabase is not configured or another error happened
 */
adminRouter.get("/images", async (_req, res) => {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return res.status(500).json({ message: "Supabase admin client is not configured" });
  }

  const bucketName = config.supabase.imagesBucket || "CsiripPics";
  const { data, error } = await supabase.storage.from(bucketName).list(uploadFolder, {
    limit: 200,
    sortBy: { column: "created_at", order: "desc" }
  });

  if (error) {
    return res.status(500).json({ message: `Supabase storage error: ${error.message}` });
  }

  const images = (data || [])
    .filter((item) => item.name && !item.name.endsWith("/"))
    .map((item) => mapStorageImageItem(supabase, bucketName, uploadFolder, item));

  return res.json(images);
});

/**
 * @swagger
 * /api/admin/images:
 *   post:
 *     summary: Upload image to Supabase bucket
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - image
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Uploaded image metadata
 *       400:
 *         description: Missing image file
 *       500:
 *         description: Supabase upload error
 */
adminRouter.post("/images", upload.single("image"), async (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ message: "image file is required" });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return res.status(500).json({ message: "Supabase admin client is not configured" });
  }

  const bucketName = config.supabase.imagesBucket || "CsiripPics";
  const safeName = sanitizeFileName(file.originalname);
  const filePath = `${uploadFolder}/${Date.now()}-${uuidv4()}-${safeName}`;

  const { error } = await supabase.storage.from(bucketName).upload(filePath, file.buffer, {
    contentType: file.mimetype || "application/octet-stream",
    upsert: false,
    cacheControl: "3600"
  });

  if (error) {
    return res.status(500).json({ message: `Supabase upload error: ${error.message}` });
  }

  const { data } = supabase.storage.from(bucketName).getPublicUrl(filePath);
  return res.status(201).json({
    id: filePath,
    path: filePath,
    name: safeName,
    publicUrl: data.publicUrl,
    size: file.size,
    mimeType: file.mimetype || "",
    createdAt: new Date().toISOString()
  });
});

/**
 * @swagger
 * /api/admin/images:
 *   delete:
 *     summary: Delete uploaded image from Supabase bucket
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - path
 *             properties:
 *               path:
 *                 type: string
 *                 example: admin-uploads/1730000000000-example.jpg
 *     responses:
 *       204:
 *         description: Image deleted
 *       400:
 *         description: Invalid or missing path
 *       500:
 *         description: Supabase delete error
 */
adminRouter.delete("/images", async (req, res) => {
  const rawPath = String(req.body?.path || "").trim();
  if (!rawPath) {
    return res.status(400).json({ message: "path is required" });
  }

  const normalizedPath = rawPath.replace(/^\/+/, "");
  if (!normalizedPath.startsWith(`${uploadFolder}/`)) {
    return res.status(400).json({ message: `path must start with ${uploadFolder}/` });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return res.status(500).json({ message: "Supabase admin client is not configured" });
  }

  const bucketName = config.supabase.imagesBucket || "CsiripPics";
  const { error } = await supabase.storage.from(bucketName).remove([normalizedPath]);
  if (error) {
    return res.status(500).json({ message: `Supabase delete error: ${error.message}` });
  }

  return res.status(204).send();
});

adminRouter.get("/localization", (_req, res) => {
  const data = readLocalization();
  return res.json(data);
});

adminRouter.post("/localization", (req, res) => {
  const key = String(req.body?.key || "").trim();
  const hu = String(req.body?.hu || "").trim();
  const en = String(req.body?.en || "").trim();

  if (!key || !hu || !en) {
    return res.status(400).json({ message: "key, hu and en are required" });
  }

  const data = upsertLocalizationEntry({ key, hu, en });
  return res.status(201).json(data);
});

adminRouter.put("/theme", (req, res) => {
  const { primary, secondary, accent, background, text } = req.body || {};

  if (!primary || !secondary || !accent || !background || !text) {
    return res.status(400).json({ message: "All theme colors are required" });
  }

  const next = mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    return {
      ...store,
      theme: { primary, secondary, accent, background, text }
    };
  });

  return res.json(next.theme);
});

adminRouter.post("/blog", (req, res) => {
  const { title, excerpt, content, tags, imageUrl, featured } = req.body || {};

  if (!title || !excerpt || !content) {
    return res.status(400).json({ message: "title, excerpt and content are required" });
  }

  const slug = String(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

  const post = {
    id: uuidv4(),
    slug: `${slug}-${Date.now().toString().slice(-5)}`,
    title,
    excerpt,
    content,
    tags: Array.isArray(tags) ? tags : [],
    imageUrl: imageUrl || "",
    featured: Boolean(featured),
    publishedAt: new Date().toISOString()
  };

  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    return {
      ...store,
      blogPosts: [post, ...store.blogPosts]
    };
  });

  return res.status(201).json(post);
});

adminRouter.put("/blog/:id", (req, res) => {
  const postId = req.params.id;
  const updates = req.body || {};
  let updatedPost = null;

  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    const nextPosts = store.blogPosts.map((post) => {
      if (post.id !== postId) {
        return post;
      }
      updatedPost = { ...post, ...updates };
      return updatedPost;
    });

    return { ...store, blogPosts: nextPosts };
  });

  if (!updatedPost) {
    return res.status(404).json({ message: "Post not found" });
  }

  return res.json(updatedPost);
});

adminRouter.delete("/blog/:id", (req, res) => {
  const postId = req.params.id;
  let changed = false;

  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    const filtered = store.blogPosts.filter((post) => post.id !== postId);
    changed = filtered.length !== store.blogPosts.length;
    return { ...store, blogPosts: filtered };
  });

  if (!changed) {
    return res.status(404).json({ message: "Post not found" });
  }

  return res.status(204).send();
});

adminRouter.put("/site", (req, res) => {
  const patch = req.body || {};

  const next = mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    return {
      ...store,
      site: {
        ...store.site,
        ...patch
      }
    };
  });

  return res.json(next.site);
});

adminRouter.get("/overview", async (_req, res) => {
  const store = ensureAdminData(readStore());
  const supabase = getSupabaseAdminClient();

  let stats = store.adminData.stats;
  let billing = store.adminData.billingRecords;

  if (supabase) {
    const [statsResp, billingRespRaw] = await Promise.all([
      supabase.from("admin_stats").select("id,title,metric_type,value,recorded_at,note,created_at"),
      supabase
        .from("admin_billing_records")
        .select("id,invoice_number,partner_name,category,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
    ]);

    let billingResp = billingRespRaw;
    if (billingResp.error && isMissingCategoryColumn(billingResp.error)) {
      billingResp = await supabase
        .from("admin_billing_records")
        .select("id,invoice_number,partner_name,amount,currency,status,issued_at,due_at,paid_at,note,created_at");
    }

    if (!statsResp.error) {
      stats = statsResp.data.map(mapStatRow);
    }
    if (!billingResp.error) {
      billing = billingResp.data.map(mapBillingRow);
    }
  }

  const totalRevenue = billing
    .filter((item) => item.status === "paid")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const incomeTotal = billing
    .filter((item) => item.category === "bevetel")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const expenseTotal = billing
    .filter((item) => item.category === "kiadas")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const unpaidCount = billing.filter((item) => item.status !== "paid").length;

  res.json({
    blogCount: store.blogPosts.length,
    statCount: stats.length,
    billingCount: billing.length,
    unpaidCount,
    totalRevenue,
    incomeTotal,
    expenseTotal,
    latestBlogPost: store.blogPosts[0] || null
  });
});

adminRouter.get("/stats", async (_req, res) => {
  const supabase = getSupabaseAdminClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("admin_stats")
      .select("id,title,metric_type,value,recorded_at,note,created_at")
      .order("recorded_at", { ascending: false })
      .order("created_at", { ascending: false });

    if (!error) {
      return res.json(data.map(mapStatRow));
    }

    return res.status(500).json({ message: `Supabase error: ${error.message}` });
  }

  const store = ensureAdminData(readStore());
  const list = [...store.adminData.stats].sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));
  return res.json(list);
});

adminRouter.post("/stats", async (req, res) => {
  const { title, metricType, value, recordedAt, note } = req.body || {};

  if (!title || value === undefined || value === null || !recordedAt) {
    return res.status(400).json({ message: "title, value and recordedAt are required" });
  }

  const item = {
    id: uuidv4(),
    title,
    metricType: metricType || "custom",
    value: Number(value),
    recordedAt,
    note: note || "",
    createdAt: new Date().toISOString()
  };

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("admin_stats")
      .insert({
        title: item.title,
        metric_type: item.metricType,
        value: item.value,
        recorded_at: item.recordedAt,
        note: item.note
      })
      .select("id,title,metric_type,value,recorded_at,note,created_at")
      .single();

    if (!error) {
      return res.status(201).json(mapStatRow(data));
    }

    return res.status(500).json({ message: `Supabase error: ${error.message}` });
  }

  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    return {
      ...store,
      adminData: {
        ...store.adminData,
        stats: [item, ...store.adminData.stats]
      }
    };
  });

  return res.status(201).json(item);
});

adminRouter.get("/billing", async (_req, res) => {
  const supabase = getSupabaseAdminClient();

  if (supabase) {
    let { data, error } = await supabase
      .from("admin_billing_records")
      .select("id,invoice_number,partner_name,category,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
      .order("issued_at", { ascending: false })
      .order("created_at", { ascending: false });

    if (error && isMissingCategoryColumn(error)) {
      const fallback = await supabase
        .from("admin_billing_records")
        .select("id,invoice_number,partner_name,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
        .order("issued_at", { ascending: false })
        .order("created_at", { ascending: false });
      data = fallback.data;
      error = fallback.error;
    }

    if (!error) {
      return res.json(data.map(mapBillingRow));
    }

    return res.status(500).json({ message: `Supabase error: ${error.message}` });
  }

  const store = ensureAdminData(readStore());
  const list = [...store.adminData.billingRecords].sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt));
  return res.json(list);
});

adminRouter.post("/billing", async (req, res) => {
  const { invoiceNumber, partnerName, category, amount, currency, status, issuedAt, dueAt, paidAt, note } = req.body || {};

  if (!invoiceNumber || !partnerName || amount === undefined || !issuedAt || !dueAt) {
    return res.status(400).json({ message: "invoiceNumber, partnerName, amount, issuedAt, dueAt are required" });
  }

  const item = {
    id: uuidv4(),
    invoiceNumber,
    partnerName,
    category: category || "egyeb",
    amount: Number(amount),
    currency: currency || "HUF",
    status: status || "draft",
    issuedAt,
    dueAt,
    paidAt: paidAt || null,
    note: note || "",
    createdAt: new Date().toISOString()
  };

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    let { data, error } = await supabase
      .from("admin_billing_records")
      .insert({
        invoice_number: item.invoiceNumber,
        partner_name: item.partnerName,
        category: item.category,
        amount: item.amount,
        currency: item.currency,
        status: item.status,
        issued_at: item.issuedAt,
        due_at: item.dueAt,
        paid_at: item.paidAt,
        note: item.note
      })
      .select("id,invoice_number,partner_name,category,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
      .single();

    if (error && isMissingCategoryColumn(error)) {
      const fallback = await supabase
        .from("admin_billing_records")
        .insert({
          invoice_number: item.invoiceNumber,
          partner_name: item.partnerName,
          amount: item.amount,
          currency: item.currency,
          status: item.status,
          issued_at: item.issuedAt,
          due_at: item.dueAt,
          paid_at: item.paidAt,
          note: item.note
        })
        .select("id,invoice_number,partner_name,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (!error) {
      return res.status(201).json(mapBillingRow(data));
    }

    return res.status(500).json({ message: `Supabase error: ${error.message}` });
  }

  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    return {
      ...store,
      adminData: {
        ...store.adminData,
        billingRecords: [item, ...store.adminData.billingRecords]
      }
    };
  });

  return res.status(201).json(item);
});

adminRouter.patch("/billing/:id/status", async (req, res) => {
  const billingId = req.params.id;
  const nextStatus = String(req.body?.status || "").trim().toLowerCase();

  if (!canUpdateStatus(nextStatus)) {
    return res.status(400).json({ message: "status must be paid or issued" });
  }

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data: current, error: fetchError } = await supabase
      .from("admin_billing_records")
      .select("id,status")
      .eq("id", billingId)
      .single();

    if (fetchError || !current) {
      return res.status(404).json({ message: "Billing record not found" });
    }

    let { data: updated, error: updateError } = await supabase
      .from("admin_billing_records")
      .update({
        status: nextStatus,
        paid_at: nextStatus === "paid" ? new Date().toISOString().slice(0, 10) : null
      })
      .eq("id", billingId)
      .select("id,invoice_number,partner_name,category,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
      .single();

    if (updateError && isMissingCategoryColumn(updateError)) {
      const fallback = await supabase
        .from("admin_billing_records")
        .update({
          status: nextStatus,
          paid_at: nextStatus === "paid" ? new Date().toISOString().slice(0, 10) : null
        })
        .eq("id", billingId)
        .select("id,invoice_number,partner_name,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
        .single();
      updated = fallback.data;
      updateError = fallback.error;
    }

    if (updateError) {
      return res.status(500).json({ message: `Supabase error: ${updateError.message}` });
    }

    return res.json(mapBillingRow(updated));
  }

  let found = false;
  let updatedItem = null;
  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    const nextBilling = store.adminData.billingRecords.map((item) => {
      if (item.id !== billingId) {
        return item;
      }
      found = true;
      updatedItem = {
        ...item,
        status: nextStatus,
        paidAt: nextStatus === "paid" ? new Date().toISOString().slice(0, 10) : null
      };
      return updatedItem;
    });

    return {
      ...store,
      adminData: {
        ...store.adminData,
        billingRecords: nextBilling
      }
    };
  });

  if (!found) {
    return res.status(404).json({ message: "Billing record not found" });
  }

  return res.json(updatedItem);
});

adminRouter.put("/billing/:id", async (req, res) => {
  const billingId = req.params.id;
  const { invoiceNumber, partnerName, category, amount, currency, status, issuedAt, dueAt, paidAt, note } = req.body || {};

  if (!invoiceNumber || !partnerName || amount === undefined || !issuedAt || !dueAt) {
    return res.status(400).json({ message: "invoiceNumber, partnerName, amount, issuedAt, dueAt are required" });
  }

  const nextItem = {
    invoiceNumber,
    partnerName,
    category: category || "egyeb",
    amount: Number(amount),
    currency: currency || "HUF",
    status: status || "draft",
    issuedAt,
    dueAt,
    paidAt: paidAt || null,
    note: note || ""
  };

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    let { data, error } = await supabase
      .from("admin_billing_records")
      .update({
        invoice_number: nextItem.invoiceNumber,
        partner_name: nextItem.partnerName,
        category: nextItem.category,
        amount: nextItem.amount,
        currency: nextItem.currency,
        status: nextItem.status,
        issued_at: nextItem.issuedAt,
        due_at: nextItem.dueAt,
        paid_at: nextItem.paidAt,
        note: nextItem.note
      })
      .eq("id", billingId)
      .select("id,invoice_number,partner_name,category,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
      .single();

    if (error && isMissingCategoryColumn(error)) {
      const fallback = await supabase
        .from("admin_billing_records")
        .update({
          invoice_number: nextItem.invoiceNumber,
          partner_name: nextItem.partnerName,
          amount: nextItem.amount,
          currency: nextItem.currency,
          status: nextItem.status,
          issued_at: nextItem.issuedAt,
          due_at: nextItem.dueAt,
          paid_at: nextItem.paidAt,
          note: nextItem.note
        })
        .eq("id", billingId)
        .select("id,invoice_number,partner_name,amount,currency,status,issued_at,due_at,paid_at,note,created_at")
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      if (error.code === "PGRST116") {
        return res.status(404).json({ message: "Billing record not found" });
      }
      return res.status(500).json({ message: `Supabase error: ${error.message}` });
    }

    return res.json(mapBillingRow(data));
  }

  let updated = null;
  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    const nextBilling = store.adminData.billingRecords.map((item) => {
      if (item.id !== billingId) return item;
      updated = {
        ...item,
        ...nextItem
      };
      return updated;
    });
    return {
      ...store,
      adminData: {
        ...store.adminData,
        billingRecords: nextBilling
      }
    };
  });

  if (!updated) {
    return res.status(404).json({ message: "Billing record not found" });
  }

  return res.json(updated);
});

adminRouter.delete("/billing/:id", async (req, res) => {
  const billingId = req.params.id;
  const supabase = getSupabaseAdminClient();

  if (supabase) {
    const { error } = await supabase.from("admin_billing_records").delete().eq("id", billingId);
    if (error) {
      return res.status(500).json({ message: `Supabase error: ${error.message}` });
    }
    return res.status(204).send();
  }

  let changed = false;
  mutateStore((rawStore) => {
    const store = ensureAdminData(rawStore);
    const nextBilling = store.adminData.billingRecords.filter((item) => item.id !== billingId);
    changed = nextBilling.length !== store.adminData.billingRecords.length;
    return {
      ...store,
      adminData: {
        ...store.adminData,
        billingRecords: nextBilling
      }
    };
  });

  if (!changed) {
    return res.status(404).json({ message: "Billing record not found" });
  }

  return res.status(204).send();
});
