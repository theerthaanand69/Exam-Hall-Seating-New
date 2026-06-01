const express = require("express");
const multer = require("multer");
const xlsx = require("xlsx");
const fs = require("fs");
const path = require("path");

const app = express();
const port = 3000;

const cors = require('cors');
app.use(cors());


// Configure Multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/");
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  },
});

//const upload = multer({ storage });
const upload = multer({ dest: 'uploads/' });

//app.post('/api/students/upload', upload.single('file'), async (req, res) => {
  // Excel processing logic
//});

// Ensure the uploads directory exists
if (!fs.existsSync("uploads")) {
  fs.mkdirSync("uploads");
}

// Store parsed data from semester files
let semesterData = {
  S2: [],
  S4: [],
  S6: []
};

// Load default semester files on server start
function loadSemesterFiles() {
  try {
    // Load S2.xlsx
    let filePath = path.join(__dirname, "S2.xlsx");
    if (fs.existsSync(filePath)) {
      const workbook = xlsx.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      semesterData.S2 = xlsx.utils.sheet_to_json(sheet);
      console.log("S2.xlsx loaded successfully with", semesterData.S2.length, "students");
    } else {
      console.warn("S2.xlsx not found");
    }

    // Load S4.xlsx
    filePath = path.join(__dirname, "S4.xlsx");
    if (fs.existsSync(filePath)) {
      const workbook = xlsx.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      semesterData.S4 = xlsx.utils.sheet_to_json(sheet);
      console.log("S4.xlsx loaded successfully with", semesterData.S4.length, "students");
    } else {
      console.warn("S4.xlsx not found");
    }

    // Load S6.xlsx
    filePath = path.join(__dirname, "S6.xlsx");
    if (fs.existsSync(filePath)) {
      const workbook = xlsx.readFile(req.file.path);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      semesterData.S6 = xlsx.utils.sheet_to_json(sheet);
      console.log("S6.xlsx loaded successfully with", semesterData.S6.length, "students");
    } else {
      console.warn("S6.xlsx not found");
    }
  } catch (error) {
    console.error("Error loading semester files:", error);
  }
  allocateSeats()
}

// Load the semester files when the server starts
loadSemesterFiles();

// Endpoint to upload a semester file
app.post("/upload", upload.single("file"), (req, res) => {
  try {
    const filePath = req.file.path;
    const fileName = req.file.originalname;
    const semester = fileName.split('.')[0]; // Assuming filename is like "S2.xlsx"
    
    const workbook = xlsx.readFile(path.join(__dirname, 'uploads', 'S2.xlsx'));

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const jsonData = xlsx.utils.sheet_to_json(sheet);

    // Update the semester data
    if (semester in semesterData) {
      semesterData[semester] = jsonData;
      res.status(200).json({ 
        success: true, 
        message: `${semester} data updated successfully with ${jsonData.length} students` 
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: "Invalid semester file. Expected S2, S4, or S6." 
      });
    }
  } catch (error) {
    console.error("Error processing file:", error);
    res.status(500).json({ success: false, error: "Failed to process file" });
  }
});

// Endpoint to allocate seats
app.post("/allocate-seats", (req, res) => {
  try {
    // Check if we have data for all semesters
    const totalStudents = semesterData.S2.length + semesterData.S4.length + semesterData.S6.length;
    if (totalStudents === 0) {
      return res.status(400).json({ success: false, error: "No student data available" });
    }

    // Create queues for each semester
    const queues = {
      S2: [...semesterData.S2],
      S4: [...semesterData.S4],
      S6: [...semesterData.S6]
    };

    // Define classroom configurations
    const classroomConfigs = [
      { columns: 6, rows: 5, name: "Hall 1" },
      { columns: 6, rows: 5, name: "Hall 2" },
      { columns: 6, rows: 5, name: "Hall 3" },
      { columns: 6, rows: 5, name: "Hall 4" },
      { columns: 6, rows: 5, name: "Hall 5" },
      { columns: 6, rows: 5, name: "Hall 6" },
      { columns: 6, rows: 5, name: "Hall 7" },
      { columns: 6, rows: 5, name: "Hall 8" },
      { columns: 6, rows: 5, name: "Hall 9" },
    ];

    // Generate seating arrangements for each hall
    const classrooms = [];
    classroomConfigs.forEach((config) => {
      const classroom = generateClassroomWithPattern(config.columns, config.rows, queues);
      classroom.name = config.name;

      // Count students per semester in this classroom
      const semesterCounts = {
        S2: 0,
        S4: 0,
        S6: 0
      };
      
      classroom.allStudents = [];
      for (let row = 0; row < config.rows; row++) {
        for (let col = 0; col < config.columns; col++) {
          const student = classroom.seating[row][col];
          if (student) {
            const semester = student.semester;
            semesterCounts[semester] = (semesterCounts[semester] || 0) + 1;
            classroom.allStudents.push(student);
          }
        }
      }
      classroom.semesterCounts = semesterCounts;
      classrooms.push(classroom);
    });

    // Check for remaining students
    let remainingStudents = 0;
    Object.keys(queues).forEach((semester) => {
      remainingStudents += queues[semester].length;
    });

    if (remainingStudents > 0) {
      return res.status(200).json({
        success: false,
        message: "Insufficient halls for all students",
        remainingStudents,
        remainingDetails: {
          S2: queues.S2.length,
          S4: queues.S4.length,
          S6: queues.S6.length
        }
      });
    }

    // Generate HTML for seating arrangement
    const html = generateHTML(classrooms, "MID SEMESTER EXAMINATION", "07.04.2025", true);
    const filePath = path.join(__dirname, "seating_arrangement.html");
    fs.writeFileSync(filePath, html);

    res.status(200).json({
      success: true,
      message: "Seating arrangement generated successfully",
      file: "/seating_arrangement.html",
    });
  } catch (error) {
    console.error("Error allocating seats:", error);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

function allocateSeats(){
    try {
        // Check if we have data for all semesters
        const totalStudents = semesterData.S2.length + semesterData.S4.length + semesterData.S6.length;
        if (totalStudents === 0) {
          return console.log("No student data available");
        }
    
        // Create queues for each semester
        const queues = {
          S2: [...semesterData.S2],
          S4: [...semesterData.S4],
          S6: [...semesterData.S6]
        };
    
        // Define classroom configurations
        const classroomConfigs = [
          { columns: 6, rows: 5, name: "Hall 1" },
          { columns: 6, rows: 5, name: "Hall 2" },
          { columns: 6, rows: 5, name: "Hall 3" },
          { columns: 6, rows: 5, name: "Hall 4" },
          { columns: 6, rows: 5, name: "Hall 5" },
          { columns: 6, rows: 5, name: "Hall 6" },
          { columns: 6, rows: 5, name: "Hall 7" },
          { columns: 6, rows: 5, name: "Hall 8" },
          { columns: 6, rows: 5, name: "Hall 9" },
        ];
    
        // Generate seating arrangements for each hall
        const classrooms = [];
        classroomConfigs.forEach((config) => {
          const classroom = generateClassroomWithPattern(config.columns, config.rows, queues);
          classroom.name = config.name;
    
          // Count students per semester in this classroom
          const semesterCounts = {
            S2: 0,
            S4: 0,
            S6: 0
          };
          
          classroom.allStudents = [];
          for (let row = 0; row < config.rows; row++) {
            for (let col = 0; col < config.columns; col++) {
              const student = classroom.seating[row][col];
              if (student) {
                const semester = student.semester;
                semesterCounts[semester] = (semesterCounts[semester] || 0) + 1;
                classroom.allStudents.push(student);
              }
            }
          }
          classroom.semesterCounts = semesterCounts;
          classrooms.push(classroom);
        });
    
        // Check for remaining students
        let remainingStudents = 0;
        Object.keys(queues).forEach((semester) => {
          remainingStudents += queues[semester].length;
        });
    
        if (remainingStudents > 0) {
          return console.log("Insufficient halls for all students, remaining students:", remainingStudents, "Details:", {
            S2: queues.S2.length,
            S4: queues.S4.length,
            S6: queues.S6.length
          });
        }
    
        // Generate HTML for seating arrangement
        const html = generateHTML(classrooms, "MID SEMESTER EXAMINATION", "07.04.2025", true);
        const filePath = path.join(__dirname, "seating_arrangement.html");
        fs.writeFileSync(filePath, html);
    
        console.log("Seating arrangement generated successfully, file path:", filePath);
      } catch (error) {
        console.error("Error allocating seats:", error);
        console.log("Internal server error:", error);
      }
}

// Function to generate seating arrangement with alternating semester pattern
function generateClassroomWithPattern(columns, rows, queues) {
  const seating = Array.from({ length: rows }, () => Array(columns).fill(null));
  const semesterPattern = ["S2", "S4", "S6", "S2", "S4", "S6"];

  // Assign seats using the alternating semester pattern
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const semesterKey = semesterPattern[col % semesterPattern.length];
      
      if (queues[semesterKey] && queues[semesterKey].length > 0) {
        const student = queues[semesterKey].shift();
        // Add semester info to the student object for counting later
        student.semester = semesterKey;
        seating[row][col] = student;
      }
    }
  }

  return { seating };
}

function generateHTML(classrooms, examName, examDate, isFN) {
    const currentDate = new Date();
    const formattedDate = `${currentDate.getDate()}.${currentDate.getMonth() + 1}.${currentDate.getFullYear()} ${isFN ? 'FN' : ''}`;
    
    let html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { 
            font-family: Arial, sans-serif; 
            margin: 0;
            padding: 0;
          }
          .classroom-container {
            page-break-after: always; 
            padding: 0; 
            width: 100%;
            box-sizing: border-box;
          }
          .classroom-container:last-child {
            page-break-after: auto;
          }
          table { 
            border-collapse: collapse; 
            width: 100%; 
            max-width: 100%; 
            margin-bottom: 20px; 
            page-break-inside: avoid; 
            font-size: 12px;
          }
          th, td { 
            border: 1px solid black;
            padding: 8px;
            text-align: center;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          th { 
            background-color: #f2f2f2; 
            font-weight: bold;
          }
          .exam-header {
            background-color: #e6e6e6;
            font-weight: bold;
          }
          .classroom-name {
            font-size: 16px;
            font-weight: bold;
            background-color: #d9d9d9;
          }
          .invigilator {
            text-align: left;
            font-weight: bold;
          }
          .course-summary {
            border-top: 2px solid black;
          }
          .reg-no {
            font-weight: bold;
          }
          .student-info {
            font-size: 10px;
            font-style: italic;
            color: #555;
          }
          .semester-s2 {
            background-color: #f0f8ff; /* Light blue for S2 */
          }
          .semester-s4 {
            background-color: #fff0f5; /* Light pink for S4 */
          }
          .semester-s6 {
            background-color: #f5fff0; /* Light green for S6 */
          }
          @media print {
            @page {
              size: landscape; 
              margin: 0.5cm; 
            }
            body {
              -webkit-print-color-adjust: exact;
              color-adjust: exact; 
            }
            .classroom-container { 
              page-break-after: always;
              width: 100%;
            }
            table{
              max-width: 99%;
            }
          }
        </style>
      </head>
      <body>`;
    
    classrooms.forEach((classroom) => {
      html += `
        <div class="classroom-container">
          <table>
            <tr class="exam-header">
              <th colspan="14">${examName}</th>
            </tr>
            <tr>
              <th colspan="12">HALL: ${classroom.name}</th>
              <th colspan="2">Date: ${examDate} ${isFN ? 'FN' : ''}</th>
            </tr>`;
      
      // Column headers for seat numbers and registration numbers
      html += `<tr>`;
      for (let i = 0; i < 7; i++) {
        html += `
          <th>Seat No.</th>
          <th>Reg No.</th>`;
      }
      html += `</tr>`;
      
      // Seating arrangement rows
      for (let row = 0; row < classroom.seating.length; row++) {
        html += `<tr>`;
        
        // First create all seat labels for this row
        for (let col = 0; col < 7; col++) {
          const seatLabel = getSeatLabel(row, col);
          html += `<td>${seatLabel}</td>`;
          
          // Get the actual student if available (we have 6 columns in seating but 7 in display)
          const studentCol = col % classroom.seating[0].length;
          const student = col < 7 && studentCol < classroom.seating[0].length ? 
                        classroom.seating[row][studentCol] : null;
          
          if (student) {
            const semesterClass = `semester-${student.semester.toLowerCase()}`;
            html += `<td class="reg-no ${semesterClass}">
                      ${student["Roll no"] || ""}
                      <div class="student-info">${student["Name"] || ""}<br>${student["Department"] || ""} - ${student["Class"] || ""} (${student.semester})</div>
                    </td>`;
          } else {
            html += `<td></td>`;
          }
        }
        html += `</tr>`;
      }
      
      // Invigilator and semester summary section
      html += `
        <tr class="course-summary">
          <td colspan="10" class="invigilator">INVIGILATOR:</td>
          <td colspan="2"></td>
          <td colspan="2"></td>
        </tr>`;
      
      // Semester summary
      Object.entries(classroom.semesterCounts).forEach(([semester, count]) => {
        const semesterClass = `semester-${semester.toLowerCase()}`;
        html += `
          <tr class="course-summary">
            <td colspan="10"></td>
            <td class="${semesterClass}">${semester}</td>
            <td>${count}</td>
            <td colspan="2"></td>
          </tr>`;
      });
      
      html += `
        </table>
      </div>`;
    });
    
    html += `
    </body>
    </html>`;
    return html;
  }
  
  // Helper function to generate seat labels (AL1, AR1, etc.)
  function getSeatLabel(row, col) {
    const columnLabels = ["AL", "AR", "BL", "BR", "CL", "CR", "DL"];
    const label = columnLabels[col] + (row + 1);
    return label;
  }

// Serve static files
app.use(express.static(__dirname));

// Start the server
app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});