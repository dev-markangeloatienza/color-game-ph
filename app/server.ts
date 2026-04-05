import { Server } from "socket.io";
import http from "http";

// Create the HTTP server
const server = http.createServer();

// Create Socket.IO server
const io = new Server(server, {
  cors: {
    origin: [
      "http://localhost:3000",
      "http://192.168.2.102:3000"
    ],
    methods: ["GET", "POST"],
    allowedHeaders: ["my-custom-header"],
    credentials: true,
  },
});

type Color = "yellow" | "white" | "pink" | "blue" | "red" | "green";
const COLORS: Color[] = ["yellow", "white", "pink", "blue", "red", "green"];

// Track active groups and their players
let activeGroups: Record<string, { players: Record<string, any>, playerCount: number }> = {};
let players: Record<string, { name: string, betAmount: Record<Color, number>, total: number, group: string | null }> = {};
let dealerId: string | null = null;

io.on("connection", (socket) => {
  console.log("User connected:", socket.id); // Debugging log for new connection

  // Initialize player data with an empty group initially
  players[socket.id] = { name: "", betAmount: { yellow: 0, white: 0, pink: 0, blue: 0, red: 0, green: 0 }, total: 0, group: null };

  // Emit current dealer status and player data to new clients
  socket.emit("dealerStatus", dealerId);

  // Emit the list of active groups to the new client
  socket.emit("activeGroups", Object.entries(activeGroups).reduce<Record<string, { playerCount: number, players: string[] }>>((acc, [groupId, group]) => {
    acc[groupId] = { playerCount: group.playerCount, players: Object.keys(group.players) };
    return acc;
  }, {}));

  // Make sure the host is the dealer when they create a group
  socket.on("hostGroup", () => {
    const groupId = "hosted_" + socket.id; // Unique group ID
    activeGroups[groupId] = { players: {}, playerCount: 0 };
    players[socket.id].group = groupId;
    dealerId = socket.id; // The host becomes the dealer
    activeGroups[groupId].players[socket.id] = players[socket.id];
    activeGroups[groupId].playerCount += 1;
    
    // Emit updated active groups to all clients
    io.emit("activeGroups", Object.entries(activeGroups).reduce<Record<string, { playerCount: number; players: string[] }>>((acc, [groupId, group]) => {
      acc[groupId] = { playerCount: group.playerCount, players: Object.keys(group.players) };
      return acc;
    }, {}));

    console.log(`Group hosted with ID: ${groupId}`);
  });


  // Handle joining an existing group
  socket.on("joinGroup", (groupId: string) => {
    const group = activeGroups[groupId];

    // Check if the group exists and is not full (limit to 4 players in this example)
    if (group && group.playerCount < 4) {
      // Ensure the player data is properly updated
      players[socket.id].group = groupId;
      
      // Add player to the group
      activeGroups[groupId].players[socket.id] = players[socket.id];
      activeGroups[groupId].playerCount += 1;

      socket.join(groupId);  // Join the room based on groupId
      console.log(`${socket.id} joined group ${groupId}`);

      // Emit updated player list to the group
      const playerList = Object.entries(activeGroups[groupId].players).map(([socketId, player]) => ({
        socketId,
        ...player  // Include player details like name, total, etc.
      }));

      // Notify everyone in the group
      io.to(groupId).emit("playerList", playerList);

      // Notify all clients about the active groups
      io.emit("activeGroups", Object.entries(activeGroups).reduce<Record<string, { playerCount: number; players: string[] }>>((acc, [groupId, group]) => {
        acc[groupId] = { playerCount: group.playerCount, players: Object.keys(group.players) };
        return acc;
      }, {}));
    } else {
      socket.emit("groupFull", "This group is full.");
    }
  });


  // Handle disconnect
  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);

    // If the user was the dealer, reset dealer status
    if (socket.id === dealerId) {
      dealerId = null;  // Reset dealer if the dealer disconnects
      io.emit("dealerAssigned", null);  // Notify all clients that there is no dealer
      console.log("Dealer left, resetting dealer ID");
    }

    // Remove the player from the active group
    const groupId = players[socket.id]?.group;
    if (groupId) {
      delete activeGroups[groupId].players[socket.id];
      activeGroups[groupId].playerCount -= 1;

      // Emit updated active groups
      io.emit("activeGroups", Object.entries(activeGroups).reduce<Record<string, { playerCount: number, players: string[] }>>((acc, [groupId, group]) => {
        acc[groupId] = { playerCount: group.playerCount, players: Object.keys(group.players) };
        return acc;
      }, {}));
    }

    // Remove the player data
    delete players[socket.id];
  });

  // Listen for setName event
  socket.on("setName", (name: string) => {
    if (players[socket.id]) {
      players[socket.id].name = name;  // Set the player's name
    }
  });

  // Listen for claimDealer event
  socket.on("claimDealer", () => {
    if (!dealerId) {
      dealerId = socket.id;
      io.emit("dealerAssigned", dealerId);  // Broadcast dealer assignment to all clients
      console.log("Dealer assigned:", dealerId);
    }
  });

  // Listen for startRound event (dealer only)

  socket.on("startRound", () => {
    if (socket.id !== dealerId) return;  // Only the dealer can start the round

    console.log("Starting round...");

    let count = 5;
    const interval = setInterval(() => {
      io.emit("countdown", count);  // Emit countdown to all clients in the group

      if (count === 0) {
        clearInterval(interval);

        const dice: Color[] = Array.from({ length: 3 }, () =>
          COLORS[Math.floor(Math.random() * COLORS.length)]
        );

        io.emit("diceResult", dice);  // Emit dice result to all clients in the group
        console.log("Dice rolled:", dice);

        // Evaluate the round results for each player in the group
        Object.entries(players).forEach(([playerSocketId, player]) => {
          if (player.group) {
            let roundTotal = player.total;

            // For each color the player bet on, check if it is in the dice result
            Object.entries(player.betAmount).forEach(([color, amount]) => {
              if (dice.includes(color as Color)) {
                // Win case: Add bet amount to total for selected color in winning dice
                roundTotal += amount;
              } else {
                // Loss case: Subtract bet amount for colors not in the dice result
                roundTotal -= amount;
              }
            });

            // Update the player's total with the calculated roundTotal
            players[playerSocketId].total = roundTotal;

            // Emit the updated player list with their new total and name only in the same group
            io.to(player.group).emit("playerList", Object.entries(players).map(([socketId, player]) => ({
              socketId,
              name: player.name,
              total: player.total,
              betAmount: player.betAmount,
              group: player.group
            })));  // Ensure that the player data includes name, total, etc.

            // Emit sound play based on result only for the group
            if (roundTotal > player.total) {
              io.to(playerSocketId).emit("playSound", "win");
            } else if (roundTotal < player.total) {
              io.to(playerSocketId).emit("playSound", "lose");
            }
          }
        });
      }

      count--;
    }, 1000);
  });



  // Handle updateBet event from the player
  socket.on("updateBet", (color: Color, amount: number) => {
    if (players[socket.id]) {
      players[socket.id].betAmount[color] = amount;
    }
  });
});

// Start the server on port 3001
server.listen(3001, () => console.log("Socket.IO server running on port 3001"));
