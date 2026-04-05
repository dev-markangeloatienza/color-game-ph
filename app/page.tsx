"use client";

import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";

type Color = "yellow" | "white" | "pink" | "blue" | "red" | "green";

const COLORS: { color: Color; bg: string; text: string }[] = [
  { color: "yellow", bg: "bg-yellow-400", text: "text-black" },
  { color: "white", bg: "bg-white", text: "text-black" },
  { color: "pink", bg: "bg-pink-500", text: "text-white" },
  { color: "blue", bg: "bg-blue-600", text: "text-white" },
  { color: "red", bg: "bg-red-600", text: "text-white" },
  { color: "green", bg: "bg-green-600", text: "text-white" },
];

// Connect to the Socket.IO server
const socket: Socket = io("http://192.168.2.102:3001");

type Player = {
  name: string;
  socketId: string;
  betAmount: Record<Color, number>;
  total: number;
  group: string | null;
};

export default function Home() {
  const [betColors, setBetColors] = useState<Color[]>([]);
  const [betAmount, setBetAmount] = useState<Record<Color, number>>({
    yellow: 0,
    white: 0,
    pink: 0,
    blue: 0,
    red: 0,
    green: 0,
  });
  const [dice, setDice] = useState<Color[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [dealerId, setDealerId] = useState<string | null>(null);
  const [myId, setMyId] = useState<string>("");
  const [name, setName] = useState<string>("");
  const [groupId, setGroupId] = useState<string>("");
  const [modalVisible, setModalVisible] = useState<boolean>(false);
  const [selectedColor, setSelectedColor] = useState<Color | null>(null);
  const [colorBetAmount, setColorBetAmount] = useState<number>(0);
  const [players, setPlayers] = useState<Player[]>([]);
  const [showResultsModal, setShowResultsModal] = useState<boolean>(false);
  const [groupJoined, setGroupJoined] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeGroups, setActiveGroups] = useState<Record<string, { playerCount: number; players: string[] }>>({});

  // Socket listeners
  useEffect(() => {
    socket.on("connect", () => {
      setMyId(socket.id);
    });

    socket.on("dealerAssigned", (id: string | null) => {
      setDealerId(id);
    });

    socket.on("playerList", (playerList: Player[]) => {
      console.log("GROUP ID:", groupId); // Debugging log
      console.log("Received player list:", playerList); // Debugging log
      const newPlayerlist = playerList.filter((player) => player.group === groupId);
      setPlayers(newPlayerlist);
    });

    socket.on("countdown", (n: number) => {
      setCountdown(n);
    });

    socket.on("diceResult", (result: Color[]) => {
      setDice(result);
      setCountdown(null);
    });

    socket.on("groupFull", (message: string) => {
      setErrorMessage(message);
    });

    socket.on("activeGroups", (groups: Record<string, { playerCount: number; players: string[] }>) => {
      setActiveGroups(groups);
    });

    return () => {
      socket.off("dealerAssigned");
      socket.off("playerList");
      socket.off("countdown");
      socket.off("diceResult");
      socket.off("groupFull");
      socket.off("activeGroups");
    };
  }, []);

  const handleStartRound = () => {
    socket.emit("startRound"); // Emit start round event to backend
  };

  const handleShowResultsModal = () => {
    setShowResultsModal(true);
  };

  const handleJoinGroup = (groupId: string) => {
    if (groupId) {
      socket.emit("joinGroup", groupId); // Join the specified group
      setGroupJoined(true);
      setErrorMessage(null); // Clear any previous error messages
    } else {
      setErrorMessage("Please select a group to join.");
    }
  };

  const handleHostGroup = () => {
    console.log("Group hosting initiated");
    console.log("My Socket ID:", socket.id);
    console.log("My ID:", myId);
    socket.emit("hostGroup"); // Host the group automatically with a unique ID
    socket.on("claimDealer",()=>{
      setGroupJoined(true);
      setDealerId(socket.id); // Set self as dealer
      setGroupId(`hosted_${dealerId}`)
      setErrorMessage(null);
    });
    
  };

  const handleColorSelection = (color: Color) => {
    if (betColors.includes(color)) {
      // Deselect the color if already selected
      setBetColors(betColors.filter((c) => c !== color));
      setBetAmount({ ...betAmount, [color]: 0 });  // Reset the bet amount for this color
    } else {
      // Select the color and open the modal to set the bet amount
      setBetColors([...betColors, color]);
      setSelectedColor(color);
      setColorBetAmount(betAmount[color] || 1);  // Default to 1 if no bet amount set
      setModalVisible(true);  // Open the modal to allow the user to set the bet amount
    }
  };

  const handleBetAmountUpdate = () => {
    if (selectedColor !== null) {
      // Update local bet amount state
      const updatedBetAmount = { ...betAmount, [selectedColor]: colorBetAmount };
      setBetAmount(updatedBetAmount);

      // Emit updated bet amount to the server
      socket.emit("updateBet", selectedColor, colorBetAmount);

      // Close modal after confirming bet
      setModalVisible(false);
    }
  };


  return (
    <main className="min-h-screen flex items-center justify-center bg-yellow-300 p-4">
      {/* Host or Join Group Section */}
      {!groupJoined && !dealerId && (
        <div className="text-center mb-4">
          <h2 className="text-2xl font-bold mb-2">Host or Join a Group</h2>
          <button
            onClick={handleHostGroup}
            className="px-6 py-2 bg-blue-600 text-white font-bold rounded"
          >
            Host a Group
          </button>
          <h3 className="text-xl mt-4">Active Groups</h3>
          <ul className="mt-2">
            {Object.entries(activeGroups).map(([groupId, { playerCount, players }]) => (
              <li key={groupId} className="mb-4">
                <div className="flex justify-between">
                  <span className="text-lg text-blue-600 font-semibold">
                    Group {groupId} - {playerCount} player{playerCount > 1 ? "s" : ""}
                  </span>
                  <button
                    onClick={() => handleJoinGroup(groupId)}
                    className="px-4 py-2 bg-black text-yellow-400 font-bold rounded"
                  >
                    Join
                  </button>
                </div>
                <div className="text-sm text-gray-500">
                  {players.join(", ")}
                </div>
              </li>
            ))}
          </ul>
          {errorMessage && <p className="text-red-500 mt-2">{errorMessage}</p>}
        </div>
      )}

      {/* Main Game Section */}
      {groupJoined && (
        <div className="bg-cyan-600 p-6 rounded-2xl w-full max-w-md shadow-2xl">
          <h1 className="text-center text-3xl font-extrabold mb-4">🎨 COLOR GAME</h1>

          {/* Bettor Name */}
          {myId !== dealerId && (
            <div className="text-center mb-4">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your name"
                className="p-2 rounded-md border-2 border-gray-300"
              />
              {!name && <div className="text-sm text-gray-500">Your Socket ID: {myId}</div>}
            </div>
          )}

          {/* Dice */}
          <div className="bg-yellow-400 border-4 border-cyan-800 rounded-xl p-6 mb-4 flex justify-center gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="w-16 h-16 rounded-md border-2 border-black animate-pulse"
                style={{ backgroundColor: dice[i] ?? "#fde68a" }}
              />
            ))}
          </div>
          {countdown !== null && (
            <p className="text-center text-3xl font-bold mt-2">{countdown}</p>
          )}

          {/* Color Grid */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {COLORS.map((c) => (
              <div
                key={c.color}
                onClick={() => handleColorSelection(c.color)}
                className={`h-20 rounded-lg border-4 flex flex-col items-center justify-center font-bold cursor-pointer
                ${c.bg} ${c.text} ${
                  betColors.includes(c.color) ? "border-black scale-105" : "border-neutral-700"
                }`}
              >
                <span>{c.color.toUpperCase()}</span>
                <span className="text-lg font-semibold">
                  ₱{betAmount[c.color] || 0}
                </span>
              </div>
            ))}
          </div>

          {/* Controls */}
          {myId === dealerId && (
            <div className="text-center">
              <button
                onClick={handleStartRound}
                className="block mx-auto mt-4 px-6 py-2 bg-black text-yellow-400 font-bold rounded"
              >
                👑 START ROUND
              </button>
              <button
                onClick={handleShowResultsModal}
                className="block mx-auto mt-4 px-6 py-2 bg-black text-yellow-400 font-bold rounded"
              >
                🧑‍💼 SHOW RESULTS
              </button>
            </div>
          )}
        </div>
      )}

      {modalVisible && selectedColor && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex justify-center items-center">
          <div className="bg-white p-6 rounded-lg shadow-lg w-80">
            <h3 className="text-xl mb-4">Set Bet for {selectedColor.toUpperCase()}</h3>
            <input
              type="number"
              value={colorBetAmount}
              onChange={(e) => setColorBetAmount(Number(e.target.value))}
              className="border-2 border-gray-300 p-2 rounded mb-4 w-full"
              min={1}
            />
            <div className="flex justify-between">
              <button
                onClick={handleBetAmountUpdate}
                className="bg-green-500 text-white px-4 py-2 rounded"
              >
                Confirm
              </button>
              <button
                onClick={() => setModalVisible(false)}
                className="bg-red-500 text-white px-4 py-2 rounded"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Results Modal */}
      {showResultsModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex justify-center items-center">
          <div className="bg-white p-6 rounded-lg shadow-lg w-96 max-h-[80vh] overflow-y-auto">
            <h3 className="text-xl text-black mb-4 text-center">Round Results</h3>
            <ul className="text-black">
              {players.map((player) => (
                <li key={player.socketId} className="mb-4">
                  <div>
                    <strong>{player.name || player.socketId}</strong> (ID: {player.socketId})
                  </div>
                  <div>Bet Amounts: {JSON.stringify(player.betAmount)}</div>
                  <div>Total: ₱{player.total}</div>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setShowResultsModal(false)}
              className="bg-red-500 text-white px-4 py-2 rounded mt-4 block mx-auto"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
