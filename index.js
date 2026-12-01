
const {
  Client, GatewayIntentBits, Partials, REST, Routes,
  SlashCommandBuilder, PermissionFlagsBits,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  StringSelectMenuBuilder, ChannelType
} = require("discord.js");
const fs = require("fs");

const TOKEN = process.env.DISCORD_TOKEN;
const OWNER_ID = "1512601238922068005";

if (!TOKEN) {
  console.error("ERROR: DISCORD_TOKEN is missing. Put your bot token in ACLClouds Startup/Environment.");
  process.exit(1);
}

const STAFF_ROLES = ["CEO","Owner","Co Owner","Co-Owner","Staff","Head Mod","Mod"];
const TICKET_STAFF_ROLES = [...STAFF_ROLES, "Trial Mod", "Helper"];
const APPEAL_STAFF_ROLES = ["CEO","Owner","Mod","Staff"];

const DATA_FILE = "./data.json";
let db = {
  invites: {},
  xp: {},
  ticketBlacklist: [],
  apBlacklist: [],
  apGrants: {},
  apKeys: {},
  giveaways: {}
};

try {
  if (fs.existsSync(DATA_FILE)) db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
} catch (e) {
  console.log("Starting with fresh data:", e.message);
}

function save() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); }
  catch (e) { console.error("Save error:", e); }
}

function hasRole(member, names) {
  return names.some(n => member.roles.cache.some(r => r.name.toLowerCase() === n.toLowerCase()));
}
function isStaff(member) {
  return member.id === OWNER_ID || hasRole(member, STAFF_ROLES);
}
function isTicketStaff(member) {
  return member.id === OWNER_ID || hasRole(member, TICKET_STAFF_ROLES);
}
function isAppealStaff(member) {
  return member.id === OWNER_ID || hasRole(member, APPEAL_STAFF_ROLES);
}
function isBlacklistManager(member) {
  return member.id === OWNER_ID || hasRole(member, STAFF_ROLES);
}
function clean(s) {
  return String(s).replace(/[^a-zA-Z0-9-_]/g, "-").slice(0, 80).toLowerCase();
}
function makeKey() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let out = "";
  for (let i=0;i<20;i++) out += chars[Math.floor(Math.random()*chars.length)];
  return out;
}
function levelFor(xp) { return Math.floor(Math.sqrt(Math.max(0,xp) / 100)); }
function xpNeeded(level) { return Math.pow(level + 1, 2) * 100; }

const commands = [
  new SlashCommandBuilder().setName("setup").setDescription("Set up a bot panel")
    .addStringOption(o => o.setName("type").setDescription("Panel to create").setRequired(true)
      .addChoices(
        {name:"Ticket", value:"ticket"},
        {name:"Rivals Panel", value:"panel"},
        {name:"Rivals Panel", value:"pandel"}
      )),
  new SlashCommandBuilder().setName("pa").setDescription("AP panel commands")
    .addSubcommand(s => s.setName("panel").setDescription("Send the AP panel"))
    .addSubcommand(s => s.setName("create").setDescription("Create a 20-letter AP key")
      .addRoleOption(o => o.setName("role").setDescription("Role granted by this key").setRequired(true))),
  new SlashCommandBuilder().setName("invite").setDescription("Invite commands")
    .addSubcommand(s => s.setName("bonus").setDescription("Show your invite bonus progress")),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Show a leaderboard")
    .addStringOption(o => o.setName("type").setDescription("Leaderboard").setRequired(true)
      .addChoices({name:"Invites",value:"invites"},{name:"Levels",value:"levels"})),
  new SlashCommandBuilder().setName("giveaway").setDescription("Create a giveaway")
    .addStringOption(o => o.setName("name").setDescription("Giveaway name").setRequired(true))
    .addIntegerOption(o => o.setName("winners").setDescription("Number of winners").setRequired(true).setMinValue(1).setMaxValue(100))
    .addIntegerOption(o => o.setName("max_entries").setDescription("Maximum entries").setRequired(true).setMinValue(1).setMaxValue(10000))
    .addRoleOption(o => o.setName("required_role").setDescription("Optional required role"))
    .addChannelOption(o => o.setName("channel").setDescription("Giveaway channel").addChannelTypes(ChannelType.GuildText)),
  new SlashCommandBuilder().setName("blacklist").setDescription("Blacklist commands")
    .addSubcommand(s => s.setName("ticket").setDescription("Blacklist a user from normal tickets")
      .addUserOption(o => o.setName("user").setDescription("User").setRequired(true)))
    .addSubcommand(s => s.setName("ap").setDescription("Blacklist a user from AP")
      .addUserOption(o => o.setName("user").setDescription("User").setRequired(true))),
  new SlashCommandBuilder().setName("unblacklist").setDescription("Remove a blacklist")
    .addSubcommand(s => s.setName("ticket").setDescription("Remove ticket blacklist")
      .addUserOption(o => o.setName("user").setDescription("User").setRequired(true)))
    .addSubcommand(s => s.setName("ap").setDescription("Remove AP blacklist")
      .addUserOption(o => o.setName("user").setDescription("User").setRequired(true)))
].map(c => c.toJSON());

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

async function registerCommands(guild) {
  try {
    await guild.commands.set(commands);
    console.log(`Commands registered in ${guild.name} (${guild.id})`);
  } catch (e) {
    console.error(`Command registration failed in ${guild.name}:`, e);
  }
}

function ticketPanel() {
  const embed = new EmbedBuilder()
    .setTitle("🎫 Ticket Support")
    .setDescription("Choose the type of ticket you need below.")
    .setColor(0x3498db);
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket_support").setLabel("Support").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket_scam").setLabel("Report a Scammer").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("ticket_giveaway").setLabel("Claim Giveaway").setStyle(ButtonStyle.Success)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket_invites").setLabel("Claim Invites").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket_role").setLabel("Claim Role").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket_appeal").setLabel("Appeal").setStyle(ButtonStyle.Primary)
  );
  return { embeds:[embed], components:[row1,row2] };
}

function rivalsPanel() {
  const embed = new EmbedBuilder()
    .setTitle("⚔️ Rivals Panel")
    .setDescription("Use the buttons below for server features.")
    .setColor(0x3498db);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("rivals_invites").setLabel("Invites").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("rivals_levels").setLabel("Levels").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("rivals_ticket").setLabel("Tickets").setStyle(ButtonStyle.Success)
  );
  return { embeds:[embed], components:[row] };
}

function apPanel() {
  const embed = new EmbedBuilder()
    .setTitle("🔑 AP Panel")
    .setDescription("Press **Redeem Key** to enter your 20-letter AP key.\nAP access can be blacklisted by staff.")
    .setColor(0x3498db);
  return {
    embeds:[embed],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ap_redeem").setLabel("Redeem Key").setStyle(ButtonStyle.Primary)
    )]
  };
}

async function ensureBlacklistRole(guild) {
  let role = guild.roles.cache.find(r => r.name === "Ticket Blacklisted");
  if (!role) {
    try { role = await guild.roles.create({name:"Ticket Blacklisted", reason:"Ticket blacklist system"}); }
    catch {}
  }
  return role;
}

async function createTicket(interaction, type) {
  const user = interaction.user;
  const isAppeal = type === "appeal";
  if (!isAppeal && db.ticketBlacklist.includes(user.id))
    return interaction.reply({content:"🚫 You are ticket blacklisted. You can only use **Appeal**.", ephemeral:true});

  if (isAppeal && !db.ticketBlacklist.includes(user.id))
    return interaction.reply({content:"You can use Appeal when you need to appeal a ticket blacklist.", ephemeral:true});

  const existing = interaction.guild.channels.cache.find(c => c.name === `${isAppeal?"appeal":"ticket"}-${clean(user.username)}`);
  if (existing) return interaction.reply({content:`You already have a ticket: ${existing}`, ephemeral:true});

  const staff = interaction.guild.roles.cache.filter(r =>
    (isAppeal ? APPEAL_STAFF_ROLES : TICKET_STAFF_ROLES).some(n => r.name.toLowerCase() === n.toLowerCase())
  );

  const overwrites = [
    {id:interaction.guild.id, deny:[PermissionFlagsBits.ViewChannel]},
    {id:user.id, allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}
  ];
  for (const role of staff.values()) overwrites.push({id:role.id, allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]});

  const channel = await interaction.guild.channels.create({
    name:`${isAppeal?"appeal":"ticket"}-${clean(user.username)}`,
    type:ChannelType.GuildText,
    permissionOverwrites:overwrites
  });

  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket_close").setLabel("Close Ticket").setStyle(ButtonStyle.Danger)
  );
  await channel.send({
    content:`<@${user.id}> ${isAppeal ? "Appeal ticket" : `${type} ticket`} created.`,
    embeds:[new EmbedBuilder().setTitle(isAppeal?"⚖️ Blacklist Appeal":"🎫 Ticket").setDescription("Staff will help you here.").setColor(0x3498db)],
    components:[closeRow]
  });
  await interaction.reply({content:`Ticket created: ${channel}`,ephemeral:true});
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  console.log(`Connected to ${client.guilds.cache.size} server(s).`);
  for (const guild of client.guilds.cache.values()) await registerCommands(guild);
  console.log("READY - slash commands registered.");
});

client.on("guildCreate", guild => registerCommands(guild));

client.on("messageCreate", async message => {
  if (!message.guild || message.author.bot) return;
  const key = `${message.guild.id}:${message.author.id}`;
  if (!db.xp[key]) db.xp[key] = {xp:0, level:0};
  db.xp[key].xp += Math.floor(Math.random()*11)+5;
  const oldLevel = db.xp[key].level;
  const newLevel = levelFor(db.xp[key].xp);
  db.xp[key].level = newLevel;
  if (newLevel > oldLevel) {
    try { await message.channel.send(`🎉 <@${message.author.id}> reached **Level ${newLevel}**!`); } catch {}
  }
  save();
});

client.on("guildMemberAdd", async member => {
  // Invite tracking works when the bot has Manage Server and GuildMembers enabled.
  try {
    if (!member.guild.invites) return;
    const oldInvites = client._inviteCache?.get(member.guild.id) || new Map();
    const newInvites = await member.guild.invites.fetch();
    client._inviteCache ??= new Map();
    client._inviteCache.set(member.guild.id, newInvites);
    let used;
    for (const inv of newInvites.values()) {
      const before = oldInvites.get(inv.code);
      if (before && inv.uses > before.uses) { used = inv; break; }
    }
    if (!used || !used.inviter) return;
    const accountAge = Date.now() - member.user.createdTimestamp;
    if (accountAge < 7*24*60*60*1000) return;
    const key = `${member.guild.id}:${used.inviter.id}`;
    db.invites[key] = (db.invites[key] || 0) + 1;
    save();
    try { await used.inviter.send(`You got **1 valid invite!** Your total is now **${db.invites[key]}**.`); } catch {}
    if (db.invites[key] % 5 === 0) {
      try { await used.inviter.send(`🎁 You reached **${db.invites[key]} valid invites** and earned a bonus milestone!`); } catch {}
    }
  } catch (e) {
    console.log("Invite tracking error:", e.message);
  }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const {commandName} = interaction;

      if (commandName === "setup") {
        if (!isStaff(interaction.member)) return interaction.reply({content:"❌ Staff only.",ephemeral:true});
        const type = interaction.options.getString("type");
        if (type === "ticket") await interaction.channel.send(ticketPanel());
        else await interaction.channel.send(rivalsPanel());
        return interaction.reply({content:"✅ Panel sent.",ephemeral:true});
      }

      if (commandName === "pa") {
        if (!isStaff(interaction.member)) return interaction.reply({content:"❌ Staff only.",ephemeral:true});
        if (interaction.options.getSubcommand() === "panel") {
          await interaction.channel.send(apPanel());
          return interaction.reply({content:"✅ AP panel sent.",ephemeral:true});
        }
        const role = interaction.options.getRole("role");
        if (role.managed || role.id === interaction.guild.id) return interaction.reply({content:"❌ That role cannot be granted by the bot.",ephemeral:true});
        const key = makeKey();
        db.apKeys[key] = {guildId:interaction.guild.id, roleId:role.id, createdBy:interaction.user.id};
        save();
        return interaction.reply({content:`🔑 AP key created for **${role.name}**:\n\`${key}\`\n\nKeep this key private.`,ephemeral:true});
      }

      if (commandName === "invite") {
        const sub = interaction.options.getSubcommand();
        const key = `${interaction.guild.id}:${interaction.user.id}`;
        const count = db.invites[key] || 0;
        if (sub === "bonus") return interaction.reply({content:`🎁 Valid invites: **${count}**\nNext 5-invite bonus: **${5-(count%5)}** more.`,ephemeral:true});
      }

      if (commandName === "leaderboard") {
        const type = interaction.options.getString("type");
        const entries = Object.entries(type==="invites"?db.invites:db.xp)
          .filter(([k])=>k.startsWith(interaction.guild.id+":"))
          .map(([k,v])=>({id:k.split(":")[1],value:type==="invites"?v:(v.level||0)}))
          .sort((a,b)=>b.value-a.value).slice(0,10);
        let text = entries.length ? entries.map((e,i)=>`${i+1}. <@${e.id}> — **${e.value}**`).join("\n") : "No data yet.";
        return interaction.reply({embeds:[new EmbedBuilder().setTitle(`🏆 ${type==="invites"?"Invite":"Level"} Leaderboard`).setDescription(text).setColor(0x3498db)]});
      }

      if (commandName === "giveaway") {
        if (!isStaff(interaction.member)) return interaction.reply({content:"❌ Staff only.",ephemeral:true});
        const name = interaction.options.getString("name");
        const winners = interaction.options.getInteger("winners");
        const max = interaction.options.getInteger("max_entries");
        const role = interaction.options.getRole("required_role");
        const channel = interaction.options.getChannel("channel") || interaction.channel;
        const id = `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
        db.giveaways[id] = {guildId:interaction.guild.id,channelId:channel.id,name,winners,max,requiredRoleId:role?.id||null,entries:[],ended:false};
        save();
        const embed = new EmbedBuilder().setTitle(`🎉 Giveaway: ${name}`).setDescription(`Winners: **${winners}**\nMax entries: **${max}**${role?`\nRequired role: <@&${role.id}>`:""}\nEntries: **0/${max}**`).setColor(0x3498db);
        await channel.send({embeds:[embed],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`giveaway_join:${id}`).setLabel("Join Giveaway").setStyle(ButtonStyle.Success))]});
        return interaction.reply({content:`✅ Giveaway created in ${channel}.`,ephemeral:true});
      }

      if (commandName === "blacklist" || commandName === "unblacklist") {
        if (!isBlacklistManager(interaction.member)) return interaction.reply({content:"❌ Staff only.",ephemeral:true});
        const type = interaction.options.getSubcommand();
        const user = interaction.options.getUser("user");
        if (commandName === "blacklist") {
          if (type==="ticket") {
            if (!db.ticketBlacklist.includes(user.id)) db.ticketBlacklist.push(user.id);
            const role = await ensureBlacklistRole(interaction.guild);
            const member = await interaction.guild.members.fetch(user.id).catch(()=>null);
            if (role && member) await member.roles.add(role).catch(()=>{});
            save();
            return interaction.reply({content:`🚫 <@${user.id}> is now ticket blacklisted. They can only use Appeal.`,ephemeral:true});
          } else {
            if (!db.apBlacklist.includes(user.id)) db.apBlacklist.push(user.id);
            const member = await interaction.guild.members.fetch(user.id).catch(()=>null);
            const grants = db.apGrants[`${interaction.guild.id}:${user.id}`] || [];
            if (member) for (const roleId of grants) await member.roles.remove(roleId).catch(()=>{});
            save();
            return interaction.reply({content:`🚫 <@${user.id}> is now AP blacklisted and AP-granted roles were removed.`,ephemeral:true});
          }
        } else {
          if (type==="ticket") {
            db.ticketBlacklist = db.ticketBlacklist.filter(x=>x!==user.id);
            const role = interaction.guild.roles.cache.find(r=>r.name.toLowerCase()==="ticket blacklisted");
            const member = await interaction.guild.members.fetch(user.id).catch(()=>null);
            if (role && member) await member.roles.remove(role).catch(()=>{});
          } else db.apBlacklist = db.apBlacklist.filter(x=>x!==user.id);
          save();
          return interaction.reply({content:`✅ <@${user.id}> was removed from the ${type} blacklist.`,ephemeral:true});
        }
      }
    }

    if (interaction.isButton()) {
      const id = interaction.customId;
      if (id.startsWith("ticket_")) {
        const type = id.replace("ticket_","");
        if (type === "close") {
          if (!isTicketStaff(interaction.member) && !interaction.channel.name.startsWith(`ticket-${clean(interaction.user.username)}`) && !interaction.channel.name.startsWith(`appeal-${clean(interaction.user.username)}`))
            return interaction.reply({content:"❌ You cannot close this ticket.",ephemeral:true});
          await interaction.reply("🔒 Closing ticket...");
          setTimeout(()=>interaction.channel.delete().catch(()=>{}),1500);
          return;
        }
        await createTicket(interaction, type);
        return;
      }

      if (id === "rivals_invites") return interaction.reply({content:`📨 You have **${db.invites[`${interaction.guild.id}:${interaction.user.id}`]||0}** valid invites.`,ephemeral:true});
      if (id === "rivals_levels") {
        const d=db.xp[`${interaction.guild.id}:${interaction.user.id}`]||{xp:0,level:0};
        return interaction.reply({content:`⭐ Level **${d.level}** — ${d.xp} XP`,ephemeral:true});
      }
      if (id === "rivals_ticket") return createTicket(interaction,"support");

      if (id === "ap_redeem") {
        if (db.apBlacklist.includes(interaction.user.id)) return interaction.reply({content:"🚫 You are AP blacklisted.",ephemeral:true});
        const modal = new ModalBuilder().setCustomId("ap_redeem_modal").setTitle("Redeem AP Key");
        const input = new TextInputBuilder().setCustomId("key").setLabel("20-letter AP key").setStyle(TextInputStyle.Short).setRequired(true).setMinLength(20).setMaxLength(20);
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }

      if (id.startsWith("giveaway_join:")) {
        const gid=id.split(":")[1], g=db.giveaways[gid];
        if (!g || g.ended) return interaction.reply({content:"❌ This giveaway is closed.",ephemeral:true});
        if (g.entries.includes(interaction.user.id)) return interaction.reply({content:"You already joined.",ephemeral:true});
        if (g.entries.length>=g.max) return interaction.reply({content:"❌ The giveaway is full.",ephemeral:true});
        if (g.requiredRoleId && !interaction.member.roles.cache.has(g.requiredRoleId)) return interaction.reply({content:"❌ You don't have the required role.",ephemeral:true});
        g.entries.push(interaction.user.id); save();
        return interaction.reply({content:`✅ You entered! **${g.entries.length}/${g.max}** entries.`,ephemeral:true});
      }
    }

    if (interaction.isModalSubmit() && interaction.customId === "ap_redeem_modal") {
      if (db.apBlacklist.includes(interaction.user.id)) return interaction.reply({content:"🚫 You are AP blacklisted.",ephemeral:true});
      const key=interaction.fields.getTextInputValue("key").trim().toUpperCase();
      const data=db.apKeys[key];
      if (!data || data.guildId!==interaction.guild.id) return interaction.reply({content:"❌ Invalid AP key.",ephemeral:true});
      const role=interaction.guild.roles.cache.get(data.roleId);
      if (!role) return interaction.reply({content:"❌ The role attached to this key no longer exists.",ephemeral:true});
      const member=interaction.member;
      await member.roles.add(role).catch(()=>{});
      const k=`${interaction.guild.id}:${interaction.user.id}`;
      db.apGrants[k] ??= [];
      if (!db.apGrants[k].includes(role.id)) db.apGrants[k].push(role.id);
      delete db.apKeys[key];
      save();
      return interaction.reply({content:`✅ Key redeemed. You received **${role.name}**.`,ephemeral:true});
    }
  } catch (e) {
    console.error("Interaction error:", e);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred)
      await interaction.reply({content:"❌ Something went wrong. Check the bot console.",ephemeral:true}).catch(()=>{});
  }
});

process.on("unhandledRejection", e => console.error("Unhandled rejection:", e));
process.on("uncaughtException", e => console.error("Uncaught exception:", e));

client.login(TOKEN).catch(e => {
  console.error("LOGIN FAILED:", e);
  process.exit(1);
});
